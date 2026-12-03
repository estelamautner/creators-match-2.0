'use strict';
// Usuários, senhas e sessão.
//
// O painel de origem tinha uma senha única. Aqui é um time: cada pessoa tem o
// seu login e o seu papel, e cada decisão registra quem fez (o brief pede o
// registro de cada aprovação, correção e escalonamento).
//
// A sessão não fica em memória: o cookie carrega o id do usuário, a validade
// e uma assinatura HMAC com SEGREDO_SESSAO. Sobrevive a reinício e a deploy.
// Junto vai uma marca da senha atual: trocar a senha de alguém derruba as
// sessões abertas daquela pessoa.

const crypto = require('crypto');
const { db, agora } = require('./db');
const { erro, lerCookies } = require('./http');

const DIAS = Number(process.env.SESSAO_DIAS || 30);
const COOKIE = 'cm_sessao';
const PAPEIS = { vendedor: 1, gestor: 2, admin: 3 };

const producao = () => !!(process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV === 'production');

let segredoTemporario = null;
function segredo() {
  if (process.env.SEGREDO_SESSAO) return process.env.SEGREDO_SESSAO;
  if (producao()) throw new Error('SEGREDO_SESSAO não está definida. Em produção o painel não sobe sem ela.');
  if (!segredoTemporario) {
    segredoTemporario = crypto.randomBytes(32).toString('hex');
    console.log('  ATENÇÃO: sem SEGREDO_SESSAO. Chave temporária: o login cai a cada reinício.');
  }
  return segredoTemporario;
}

// ───────────────────────────────────────────────────────── senhas

function hashSenha(senha) {
  if (String(senha || '').length < 10) throw erro(400, 'A senha precisa ter pelo menos 10 caracteres.');
  const sal = crypto.randomBytes(16);
  return 'scrypt$' + sal.toString('hex') + '$' + crypto.scryptSync(String(senha), sal, 64).toString('hex');
}

function conferirSenha(senha, guardado) {
  const [alg, sal, h] = String(guardado || '').split('$');
  if (alg !== 'scrypt' || !sal || !h) return false;
  const calc = crypto.scryptSync(String(senha || ''), Buffer.from(sal, 'hex'), 64);
  const esperado = Buffer.from(h, 'hex');
  return calc.length === esperado.length && crypto.timingSafeEqual(calc, esperado);
}

// Login com e-mail inexistente também calcula um scrypt: o tempo de resposta
// não diz se o e-mail existe.
const HASH_FALSO = hashSenha('senha-que-ninguem-usa-0000');

const marcaDaSenha = hash => crypto.createHash('sha256').update(String(hash)).digest('base64url').slice(0, 12);

// ───────────────────────────────────────────────────────── token

const assinar = carga => crypto.createHmac('sha256', segredo()).update('sessao:' + carga).digest('base64url');

function criarToken(usuario, agoraMs = Date.now()) {
  const carga = Buffer.from(JSON.stringify({ u: usuario.id, v: marcaDaSenha(usuario.senha_hash), exp: agoraMs + DIAS * 864e5 })).toString('base64url');
  return carga + '.' + assinar(carga);
}

function lerToken(token, agoraMs = Date.now()) {
  const [carga, ass] = String(token || '').split('.');
  if (!carga || !ass) return null;
  const a = Buffer.from(ass), b = Buffer.from(assinar(carga));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let d = null;
  try { d = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')); } catch { return null; }
  return d && d.exp > agoraMs ? d : null;
}

function usuarioDoToken(token) {
  const d = lerToken(token);
  if (!d) return null;
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ? AND ativo = 1').get(Number(d.u));
  return u && marcaDaSenha(u.senha_hash) === d.v ? u : null;
}

const usuarioDaRequisicao = req => usuarioDoToken(lerCookies(req)[COOKIE]);

const cookieSessao = (token, https) =>
  `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DIAS * 86400}` + (https ? '; Secure' : '');
const cookieSaida = https => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` + (https ? '; Secure' : '');

// ───────────────────────────────────────────────────────── freio

// 8 erros por IP em 15 minutos travam novas tentativas, como na origem. O
// mapa fica em memória de propósito: reiniciar o processo zera o freio, o que
// é aceitável, e não grava IP de ninguém no banco.
const ERROS = new Map();
const MAX_ERROS = 8;
const JANELA_MS = 15 * 60 * 1000;

function minutosBloqueado(ip) {
  const r = ERROS.get(ip);
  if (!r) return 0;
  if (Date.now() - r.desde > JANELA_MS) { ERROS.delete(ip); return 0; }
  return r.n >= MAX_ERROS ? Math.ceil((JANELA_MS - (Date.now() - r.desde)) / 60000) : 0;
}
function registrarErro(ip) {
  const r = ERROS.get(ip);
  if (!r || Date.now() - r.desde > JANELA_MS) ERROS.set(ip, { n: 1, desde: Date.now() });
  else r.n++;
  if (ERROS.size > 5000) ERROS.clear();
}

// ───────────────────────────────────────────────────────── usuários

const publico = u => u && { id: u.id, nome: u.nome, email: u.email, papel: u.papel, assinatura: u.assinatura, ativo: !!u.ativo };
const podePapel = (u, minimo) => !!u && (PAPEIS[u.papel] || 0) >= (PAPEIS[minimo] || 0);

function login(email, senha, ip) {
  const min = minutosBloqueado(ip);
  if (min) throw erro(429, `Muitas tentativas erradas. Tente de novo em ${min} minuto(s).`);
  const u = db.prepare('SELECT * FROM usuarios WHERE email = ? AND ativo = 1').get(String(email || '').trim().toLowerCase());
  const ok = u ? conferirSenha(senha, u.senha_hash) : (conferirSenha(senha, HASH_FALSO) && false);
  if (!ok) { registrarErro(ip); throw erro(401, 'E-mail ou senha não conferem.'); }
  ERROS.delete(ip);
  return { usuario: publico(u), token: criarToken(u) };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function criarUsuario({ nome, email, papel = 'vendedor', senha, assinatura = '' }) {
  nome = String(nome || '').trim();
  email = String(email || '').trim().toLowerCase();
  if (!nome) throw erro(400, 'Falta o nome.');
  if (!EMAIL.test(email)) throw erro(400, 'E-mail inválido.');
  if (!PAPEIS[papel]) throw erro(400, 'Papel inválido: use vendedor, gestor ou admin.');
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) throw erro(409, 'Já existe um usuário com esse e-mail.');
  const r = db.prepare('INSERT INTO usuarios (nome, email, papel, senha_hash, assinatura, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
    .run(nome, email, papel, hashSenha(senha), String(assinatura || '').trim(), agora());
  return Number(r.lastInsertRowid);
}

function trocarSenha(id, senha) {
  db.prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?').run(hashSenha(senha), Number(id));
}

module.exports = {
  COOKIE, PAPEIS, segredo, hashSenha, conferirSenha, criarToken, lerToken, usuarioDoToken, usuarioDaRequisicao,
  cookieSessao, cookieSaida, login, criarUsuario, trocarSenha, publico, podePapel, producao
};
