'use strict';
const { db, agora, lerJson } = require('./db');
const { erro } = require('./http');
const { classificar, nichosDoTexto } = require('./prefiltro');
const { nomeDe } = require('./taxonomia');
const { dataBR, diasEntre } = require('./datas');

const REDES = ['instagram', 'tiktok'];
const chave = s => String(s ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function handle(valor) {
  const s = String(valor || '').trim().replace(/^@/, '').toLowerCase();
  return /^(?!.*\.\.)(?!\.)(?!.*\.$)[a-z0-9._]{1,30}$/.test(s) ? s : '';
}
function inteiro(v) {
  if (v === '' || v == null || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : /^\d+$/.test(String(v)) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function diaValido(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
}
function instante(v) {
  if (typeof v !== 'string' || !diaValido(v.slice(0, 10)) || !/T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(v) || !Number.isFinite(Date.parse(v))) return '';
  return new Date(v).toISOString();
}
function contem(texto, token) {
  const rx = token.startsWith('#') ? /(?<![\p{L}\p{M}\p{N}_#])#[\p{L}\p{M}\p{N}_]+/gu : /(?<![\w.@])@[a-z\d_]+(?:\.[a-z\d_]+)*/gi;
  return (String(texto || '').normalize('NFC').match(rx) || []).some(t => t.toLowerCase() === token.normalize('NFC').toLowerCase());
}
function urlPost(rede, valor, autor) {
  let u;
  try { u = new URL(valor); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
  const host = u.hostname.replace(/^www\./, '');
  if (rede === 'instagram' && host === 'instagram.com') {
    const m = /^\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname);
    // O shortcode identifica o mesmo conteúdo em /p e /reel.
    if (m) return 'https://www.instagram.com/p/' + m[1] + '/';
  }
  if (rede === 'tiktok' && host === 'tiktok.com') {
    const m = /^\/@([a-z0-9._]+)\/(video|photo)\/(\d+)\/?$/i.exec(u.pathname);
    if (m && m[1].toLowerCase() === autor) return 'https://www.tiktok.com/@' + autor + '/' + m[2] + '/' + m[3];
  }
  return '';
}
function localDeclarado(bio, cidades) {
  const texto = chave(bio);
  return cidades.find(c => {
    const nome = chave(c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return nome && new RegExp('(?:^|\\b)(?:moro em|resido em|morando em|basead[oa] em)\\s+' + nome + '(?![\\p{L}\\p{N}_])', 'u').test(texto);
  }) || '';
}
function avaliar(c, p, rotulos) {
  const k = c.criterios;
  if (!p.publico || p.seguidores == null || p.seguidores < k.seguidores_min || p.seguidores > Math.min(30000, k.seguidores_max))
    return [0, 'Privacidade ou seguidores fora dos critérios'];
  if (!p.prova) return [0, 'Falta um post com #publi'];
  if (k.exclusoes.includes(p.handle)) return [0, 'Exclusão do briefing'];
  const nicho = rotulos.filter(n => k.nichos.includes(n.nicho)).sort((a, b) => b.confianca - a.confianca)[0];
  if (!nicho || nicho.confianca < 40) return [0, 'Nicho a conferir'];
  let bonus = 0, local = p.cidade ? 'outra cidade' : 'residência a confirmar';
  const ufCompativel = !k.ufs.length || !p.uf || k.ufs.includes(p.uf);
  if (ufCompativel && p.cidade && k.cidades.some(s => chave(s) === chave(p.cidade))) { bonus = 30; local = 'reside na cidade do briefing'; }
  else if (ufCompativel && p.cidade && c.proximas.some(s => chave(s) === chave(p.cidade))) { bonus = 18; local = 'reside em cidade próxima indicada pela marca'; }
  else if (p.uf && k.ufs.includes(p.uf)) { bonus = 5; local = 'mesmo estado'; }
  return [nicho.confianca + bonus, nomeDe(nicho.nicho) + ' · ' + local];
}
function gravar(c, entrada, origem, quando = agora()) {
  if (!entrada || typeof entrada !== 'object') throw erro(400, 'Perfil inválido.');
  const rede = entrada.rede, h = handle(entrada.handle);
  if (!REDES.includes(rede) || !c[rede] || !h || typeof entrada.publico !== 'boolean' || inteiro(entrada.seguidores) === null) throw erro(400, 'Informe rede habilitada, perfil, privacidade e seguidores conferidos.');
  const existente = db.prepare('SELECT * FROM bot_perfis WHERE campanha_id=? AND rede=? AND handle=?').get(c.id, rede, h);
  const posts = new Map();
  for (const post of (Array.isArray(entrada.posts) ? entrada.posts : []).slice(0, 24)) {
    if (!post || typeof post !== 'object') continue;
    const url = urlPost(rede, post.url, h);
    const data = instante(post.publicado_em) || (diaValido(post.publicado_em) ? post.publicado_em : '');
    if (url && data && data.slice(0, 10) <= quando.slice(0, 10) && (data.length === 10 || data <= quando)) posts.set(url, { post_id: url, legenda: String(post.legenda || '').slice(0, 4500) });
  }
  const amostra = [...posts.values()];
  const publi = amostra.find(p => contem(p.legenda, '#publi'));
  if (!c.simulado && rede === 'instagram' && db.prepare("SELECT 1 FROM criadores WHERE handle=? AND origem='semente'").get(h)) return null;
  if (!existente && (!publi || !entrada.publico || inteiro(entrada.seguidores) > 30000)) return null;
  const p = { handle: h, publico: entrada.publico, seguidores: inteiro(entrada.seguidores), prova: publi?.post_id || existente?.prova || '',
    cidade: String(entrada.cidade || existente?.cidade || localDeclarado(entrada.bio, [...c.criterios.cidades, ...c.proximas])).trim().slice(0, 100),
    uf: String(entrada.uf || existente?.uf || '').trim().toUpperCase().slice(0, 2) };
  let rotulos = amostra.length ? classificar('', amostra) : lerJson(existente?.nichos, []);
  // Uma legenda e uma bio concordantes oferecem duas fontes para perfis menores.
  if (!rotulos.length && amostra.length) {
    const naBio = new Set(nichosDoTexto(entrada.bio).map(n => n.nicho));
    rotulos = nichosDoTexto(amostra[0].legenda).filter(n => naBio.has(n.nicho)).slice(0, 2)
      .map(n => ({ nicho: n.nicho, confianca: 45, prova: [amostra[0].post_id] }));
  }
  const [nota, motivo] = avaliar(c, p, rotulos);
  const pessoa = existente?.pessoa || (entrada.pessoa ? 'pessoa:' + String(entrada.pessoa).trim().slice(0, 100) : rede + ':' + h);
  const r = db.prepare(`INSERT INTO bot_perfis(campanha_id, rede, handle, pessoa, publico, seguidores, prova, nichos, cidade, uf, nota, motivo, origem, lido_em)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(campanha_id,rede,handle) DO UPDATE SET publico=excluded.publico, seguidores=excluded.seguidores,
    prova=excluded.prova, nichos=excluded.nichos, cidade=excluded.cidade, uf=excluded.uf, nota=excluded.nota, motivo=excluded.motivo, origem=excluded.origem, lido_em=excluded.lido_em RETURNING id`)
    .get(c.id, rede, h, pessoa, +p.publico, p.seguidores, p.prova, JSON.stringify(rotulos), p.cidade, p.uf, nota, motivo, origem, quando);
  return r.id;
}
function bloqueado(p) {
  return !!db.prepare('SELECT 1 FROM bot_bloqueios WHERE chave IN (?,?,?)').get(p.pessoa, p.rede + ':' + p.handle, 'demo:' + p.campanha_id + ':' + p.pessoa)
    || !!db.prepare(`SELECT 1 FROM criadores WHERE nao_contatar=1 AND (handle=? OR handle IN
      (SELECT handle FROM bot_perfis WHERE pessoa=? AND rede='instagram'))`).get(p.rede === 'instagram' ? p.handle : '', p.pessoa);
}
function permissao(p) {
  if (p.permissao) return true;
  return p.rede === 'instagram' && !!db.prepare('SELECT 1 FROM criadores WHERE handle=? AND escopo_contato=1 AND consentimento_em!=? AND origem!=?').get(p.handle, '', 'semente');
}
function elegivel(p, hoje) {
  return p.nota > 0 && diasEntre(dataBR(p.lido_em), hoje) <= 30 && !bloqueado(p) && permissao(p);
}
module.exports = { REDES, chave, handle, inteiro, diaValido, instante, contem, urlPost, avaliar, gravar, bloqueado, permissao, elegivel };
