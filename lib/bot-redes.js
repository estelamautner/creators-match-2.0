'use strict';
const { db, estadoLer, estadoGravar, transacao, agora, lerJson } = require('./db');
const { dataBR, diasEntre } = require('./datas');
const { erro } = require('./http');
const trava = require('./trava');
const perfis = require('./bot-perfis');

function limiteLeituras() {
  const v = Number(process.env.BOT_LIMITE_LEITURAS_DIA ?? 120);
  return Number.isSafeInteger(v) && v >= 0 ? v : 0;
}
async function modash(caminho, parametros) {
  if (trava.ativa()) throw trava.erro();
  if (!process.env.MODASH_TOKEN) throw erro(409, 'Conecte a Modash RAW ou registre a evidência pelo painel.');
  // Reserva antes da chamada, inclusive se a conexão cair depois de o fornecedor recebê-la.
  transacao(() => {
    const chave = 'bot:leituras:' + dataBR();
    const n = Number(estadoLer(chave) || 0);
    if (n >= limiteLeituras()) throw erro(429, 'Cota diária de leituras atingida.');
    estadoGravar(chave, n + 1);
  });
  const url = new URL('https://api.modash.io/v1/raw/' + caminho);
  url.search = new URLSearchParams(parametros).toString();
  const r = await fetch(url.href, { headers: { Authorization: 'Bearer ' + process.env.MODASH_TOKEN }, redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw erro(r.status === 429 ? 429 : 502, 'A Modash respondeu HTTP ' + r.status + '.');
  const dados = await r.json();
  if (dados.success === false || dados.error) throw erro(502, 'O fornecedor não concluiu a leitura.');
  return dados;
}
function postDaRede(rede, p) {
  const ig = rede === 'instagram';
  const autor = perfis.handle(ig ? p.user?.username : p.author?.uniqueId);
  const segundos = perfis.inteiro(ig ? p.taken_at : p.createTime);
  if (!autor || !segundos || segundos > 9e10) return null;
  const tipo = p.imagePost ? 'photo' : 'video';
  const url = perfis.urlPost(rede, ig ? 'https://www.instagram.com/p/' + (p.code || '') + '/'
    : 'https://www.tiktok.com/@' + autor + '/' + tipo + '/' + (p.id || ''), autor);
  if (!url) return null;
  const s = p.stats || {};
  return { rede, handle: autor, url, publicado_em: new Date(segundos * 1000).toISOString(), legenda: ig ? (p.caption?.text || '') : (p.desc || ''),
    mencoes: ig ? (p.usertags?.in || []).map(t => perfis.handle(t.user?.username)).filter(Boolean) : [],
    curtidas: ig ? (p.like_and_view_counts_disabled ? null : p.like_count) : s.diggCount,
    comentarios: ig ? p.comment_count : s.commentCount, compartilhamentos: ig ? null : s.shareCount,
    visualizacoes: ig ? (p.like_and_view_counts_disabled ? null : p.view_count ?? p.play_count) : s.playCount,
    salvos: ig ? null : s.collectCount };
}
async function pagina(rede, tipo, termo, cursor = '') {
  const ig = rede === 'instagram', tag = tipo === 'hashtag';
  const caminho = (ig ? 'ig/' : 'tiktok/') + (tag ? (ig ? 'hashtag-feed' : 'challenge-feed') : 'user-feed');
  const q = tag && ig ? { hashtag: termo, type: 'top' } : { url: tag ? '#' + termo : '@' + termo };
  if (cursor) q.after = cursor;
  const d = await modash(caminho, q);
  const itens = ig ? d.items : tag ? d.challenge_feed?.itemList : d.user_feed?.items;
  if (!Array.isArray(itens)) throw erro(502, 'O fornecedor devolveu um feed sem a lista de posts.');
  const mais = ig ? d.more_available : d.hasMore;
  const posts = itens.map(p => postDaRede(rede, p)).filter(Boolean);
  return { posts, incompleta: posts.length !== itens.length, fim: mais === false, cursor: mais ? String((ig ? d.end_cursor : d.maxCursor) ?? '') : '' };
}
async function perfil(rede, h) {
  const ig = rede === 'instagram';
  const d = await modash((ig ? 'ig' : 'tiktok') + '/user-info', { url: '@' + h });
  const u = ig ? d : d.user_info?.userInfo?.user;
  const privado = ig ? u?.is_private : u?.privateAccount ?? u?.secret;
  const seguidores = perfis.inteiro(ig ? u?.follower_count : d.user_info?.userInfo?.stats?.followerCount);
  if (perfis.handle(ig ? u?.username : u?.uniqueId) !== h || typeof privado !== 'boolean' || seguidores == null) throw erro(502, 'Faltam a identidade, os seguidores ou a privacidade na leitura do perfil.');
  return { rede, handle: h, publico: !privado, seguidores, bio: String((ig ? u.biography : u.signature) || '').slice(0, 500) };
}
async function descobrir(c, rede) {
  const vistos = new Set();
  let novos = 0, leituras = 0, erros = 0, cursor = '';
  for (let n = 0; n < 3 && leituras < 12; n++) {
    const feed = await pagina(rede, 'hashtag', 'publi', cursor);
    for (const prova of feed.posts) {
      if (vistos.has(prova.handle) || !perfis.contem(prova.legenda, '#publi')) continue;
      vistos.add(prova.handle);
      const cache = db.prepare('SELECT * FROM bot_cache WHERE rede=? AND handle=?').get(rede, prova.handle);
      let p = cache && diasEntre(dataBR(cache.lido_em), dataBR()) < 3 ? lerJson(cache.dados, null) : null;
      let medicao = cache?.lido_em;
      if (!p) {
        if (leituras >= 12) break;
        leituras++;
        try {
          p = await perfil(rede, prova.handle);
          if (p.publico && p.seguidores <= 30000) p.posts = (await pagina(rede, 'perfil', p.handle)).posts.filter(x => x.handle === p.handle)
            .slice(0, 12).map(x => ({ url: x.url, legenda: x.legenda, publicado_em: x.publicado_em }));
        } catch (e) {
          if (e.status === 429 || e.trava || e.status === 409) throw e;
          if (++erros >= 3) throw erro(502, 'Três leituras de perfil falharam. Os dados anteriores foram preservados.');
          continue;
        }
        medicao = agora();
        db.prepare('INSERT OR REPLACE INTO bot_cache(rede,handle,lido_em,dados) VALUES(?,?,?,?)').run(rede, p.handle, medicao, JSON.stringify(p));
      }
      if (perfis.gravar(c, { ...p, posts: [prova, ...(p.posts || [])] }, 'Modash RAW', medicao)) novos++;
    }
    if (feed.fim || !feed.cursor || cursor === feed.cursor) break;
    cursor = feed.cursor;
  }
  return { processados: novos, falhas: erros };
}
async function porLink(rede, url) {
  const caminho = new URL(url).pathname.split('/').filter(Boolean);
  const ig = rede === 'instagram';
  const d = await modash(ig ? 'ig/media-info' : 'tiktok/media-info', ig ? { code:caminho[1] } : { url:caminho.at(-1) });
  const bruto = ig ? d.items?.[0] : d.media?.itemInfo?.itemStruct;
  return bruto ? postDaRede(rede, bruto) : null;
}
async function publicacoes(p, inicio, receber) {
  let cursor = '', incompleta = false;
  for (let i = 0; i < 4; i++) {
    const feed = await pagina(p.rede, 'perfil', p.handle, cursor);
    incompleta ||= feed.incompleta;
    for (const post of feed.posts) if (post.handle === p.handle && post.publicado_em >= inicio) receber(post);
    if (feed.fim) return incompleta ? 'parcial' : 'conferido';
    if (!feed.cursor || feed.cursor === cursor) break;
    cursor = feed.cursor;
  }
  return 'parcial';
}
function conta(c, rede) {
  const nome = rede === 'instagram' ? 'BOT_IG_' : 'BOT_TT_';
  const marca = perfis.handle(process.env[nome + 'MARCA']);
  const id = process.env[nome + 'ID'], token = process.env[nome + 'TOKEN'];
  if (!marca || marca !== c[rede] || !id || !token) return null;
  return { id, token };
}
function podeEnviar(c, p, ms = Date.now()) {
  if (!c.automatico || !conta(c, p.rede) || !p.conversa || !p.entrada_em) return false;
  const idade = ms - Date.parse(p.entrada_em);
  return idade >= 0 && idade < (p.rede === 'instagram' ? 24 : 48) * 3600000;
}
async function enviar(c, p, texto) {
  if (trava.ativa()) throw trava.erro();
  if (!podeEnviar(c, p)) throw erro(409, 'O canal da marca precisa de uma conversa aberta pelo criador.');
  const ig = p.rede === 'instagram', { id, token } = conta(c, p.rede);
  const url = ig ? 'https://graph.instagram.com/v27.0/' + encodeURIComponent(id) + '/messages'
    : 'https://business-api.tiktok.com/open_api/v1.3/business/message/send/';
  const corpo = ig ? { recipient: { id: p.conversa }, message: { text: texto } }
    : { business_id: id, recipient_type: 'CONVERSATION', recipient: p.conversa, message_type: 'TEXT', text: { body: texto } };
  const headers = ig ? { Authorization: 'Bearer ' + token } : { 'Access-Token': token };
  const resposta = await fetch(url, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(corpo), redirect: 'error', signal: AbortSignal.timeout(12000) });
  const d = await resposta.json();
  const recibo = ig ? d.message_id : d.code === 0 && d.data?.message?.message_id;
  if (!resposta.ok || !recibo) throw erro(502, 'Envio sem recibo. Confira a conversa da marca.');
  return String(recibo);
}
module.exports = { limiteLeituras, descobrir, porLink, publicacoes, conta, podeEnviar, enviar };
