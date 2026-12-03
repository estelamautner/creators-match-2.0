'use strict';
const { db, agora, estadoLer, estadoGravar } = require('./db');
const { dataBR, diasEntre } = require('./datas');
const bot = require('./bot');
const perfis = require('./bot-perfis');
const redes = require('./bot-redes');
const relatorio = require('./bot-relatorio');
const trava = require('./trava');

async function despachar(c) {
  if (!c.automatico || !bot.origemPublica()) return;
  const fila = db.prepare(`SELECT m.*,p.rede FROM bot_mensagens m JOIN bot_perfis p ON p.id=m.perfil_id
    WHERE p.campanha_id=? AND m.situacao='pendente' AND p.conversa!='' AND m.detalhe!='Envio manual solicitado' ORDER BY m.id`).all(c.id);
  for (const m of fila) {
    c = bot.ler(c.id);
    if (bot.encerrada(c) || c.convites_pausados || trava.ativa()) break;
    const p = bot.participante(c, m.perfil_id);
    if (!redes.podeEnviar(c, p)) continue;
    // A reserva em disco precede a rede. Um timeout ou reinício exige reconciliação.
    let t;
    try { t = bot.assumir(c, m, 'API').texto; }
    catch (e) {
      db.prepare("UPDATE bot_mensagens SET detalhe=? WHERE id=? AND situacao='pendente'").run(e.message, m.id);
      continue;
    }
    try {
      const recibo = await redes.enviar(c, p, t);
      bot.concluirEnvio(c, m, recibo);
    } catch {
      db.prepare("UPDATE bot_mensagens SET detalhe=? WHERE id=? AND situacao='conferir'").run('Sem confirmação da API. Confira a caixa de mensagens da marca antes de repetir.', m.id);
    }
  }
}
async function verificar(c, p, quando) {
  const receber = post => {
    if (!post || post.handle !== p.handle || post.publicado_em < p.autorizado_em) return;
    if (dataBR(post.publicado_em) > p.conferir_em || post.publicado_em > quando || !perfis.contem(post.legenda, c.hashtag)) return;
    if (!perfis.contem(post.legenda, '@' + c[p.rede]) && !post.mencoes.includes(c[p.rede])) return;
    relatorio.registrar(c, p, post, 'Modash RAW', quando);
  };
  const cobertura = await redes.publicacoes(p, p.autorizado_em, receber);
  const faltam = db.prepare(`SELECT l.url FROM bot_links_criador l WHERE l.perfil_id=?
    AND NOT EXISTS (SELECT 1 FROM bot_publicacoes s WHERE s.perfil_id=l.perfil_id AND s.url=l.url)`).all(p.id);
  for (const l of faltam) {
    const post = await redes.porLink(p.rede, l.url);
    if (post?.url === l.url) receber(post);
  }
  db.prepare('UPDATE bot_perfis SET checado_em=?,cobertura=? WHERE id=?').run(quando, cobertura, p.id);
}
function deveConferir(p, hoje) {
  if (!p.conferir_em || p.conferir_em > hoje) return false;
  if (!p.checado_em) return true;
  const anterior = dataBR(p.checado_em);
  if (anterior === hoje) return false;
  if (anterior <= p.conferir_em || p.cobertura === 'falhou') return true;
  return p.cobertura === 'parcial' && diasEntre(p.conferir_em, hoje) <= 3;
}
const rodando = new Set();
async function rodar(id, quando = agora()) {
  if (rodando.has(id)) return { andamento: true };
  rodando.add(id);
  const resultado = { avisos: [] };
  try {
    let c = bot.ler(id);
    if (bot.encerrada(c)) return resultado;
    const hoje = dataBR(quando);
    bot.organizar(c, quando);
    if (trava.ativa()) return resultado;
    if (c.coleta && process.env.MODASH_TOKEN) {
      const fila = db.prepare("SELECT * FROM bot_perfis WHERE campanha_id=? AND estado='aceito' AND conferir_em<=? ORDER BY coalesce(checado_em,''),id").all(c.id, hoje);
      for (const p of fila) {
        if (!deveConferir(p, hoje) || perfis.bloqueado(p)) continue;
        try { await verificar(c, p, quando); }
        catch (e) {
          resultado.avisos.push('@' + p.handle + ' · leitura pendente');
          if (e.status === 429 || e.trava) break;
          db.prepare("UPDATE bot_perfis SET checado_em=?,cobertura='falhou' WHERE id=?").run(quando, p.id);
        }
      }
      c = bot.ler(id);
      if (!bot.encerrada(c) && !c.convites_pausados && bot.vagas(c)) {
        for (const rede of perfis.REDES.filter(r => c[r])) {
          const k = 'bot:descoberta:' + id + ':' + rede;
          if (estadoLer(k) === hoje) continue;
          const tentativa = estadoLer(k + ':tentativa');
          if (tentativa && Date.parse(quando) - Date.parse(tentativa) < 3600000) continue;
          estadoGravar(k + ':tentativa', quando);
          try {
            const r = await redes.descobrir(c, rede);
            resultado[rede] = r;
            if (r.falhas) resultado.avisos.push(rede + ' · ' + r.falhas + ' leitura(s) pendente(s)');
            estadoGravar(k, hoje);
          } catch (e) { resultado.avisos.push(rede + ' · ' + (e.status ? e.message : 'Falha na conexão com o fornecedor.')); }
        }
      }
    }
    c = bot.ler(id);
    bot.organizar(c, quando);
    if (!c.convites_pausados && !bot.encerrada(c)) await despachar(c);
    if (resultado.avisos.length || resultado.instagram || resultado.tiktok) estadoGravar('bot:leitura:' + id, JSON.stringify({ em: quando, ...resultado }));
    return resultado;
  } finally { rodando.delete(id); }
}
function agendar() {
  if (!(Number(process.env.ROTINA_H ?? 24) > 0)) return;
  let ocupado = false;
  const passo = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      db.prepare("DELETE FROM bot_cache WHERE lido_em < strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 days')").run();
      for (const c of db.prepare("SELECT campanha_id FROM bot_campanhas b JOIN campanhas c ON c.id=b.campanha_id WHERE c.status NOT IN ('encerrada','concluida')").all()) {
        try { await rodar(c.campanha_id); } catch (e) { console.error('[Bot] campanha', c.campanha_id, e.message); }
      }
    } finally { ocupado = false; }
  };
  setTimeout(passo, 5000).unref();
  setInterval(passo, 5 * 60000).unref();
}
module.exports = { rodar, verificar, despachar, agendar };
