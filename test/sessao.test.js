'use strict';
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');

let srv, admin, vendedor;
before(async () => {
  srv = await ajuda.subirServidor();
  admin = ajuda.criarUsuario({ papel: 'admin' });
  vendedor = ajuda.criarUsuario({ papel: 'vendedor' });
});
after(() => srv.fechar());

test('senha errada dá 401 e a certa entra', async () => {
  const c = ajuda.cliente(srv.base);
  assert.equal((await c.pedir('POST', '/api/login', { email: admin.email, senha: 'errada-errada-1' })).status, 401);
  const r = await c.pedir('POST', '/api/login', { email: admin.email, senha: admin.senha });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const eu = await c.pedir('GET', '/api/eu');
  assert.equal(eu.status, 200);
  assert.equal(eu.dados.usuario.email, admin.email);
  assert.equal(eu.dados.usuario.senha_hash, undefined, 'hash da senha nunca sai na API');
});

test('sem sessão, a API responde 401', async () => {
  const r = await ajuda.cliente(srv.base).pedir('GET', '/api/eu');
  assert.equal(r.status, 401);
});

test('o login continua valendo depois de reiniciar o processo', async () => {
  const c = await ajuda.entrar(srv.base, admin);
  const token = c.cookie.split('=')[1];
  // Outro processo, com o mesmo banco e a mesma chave: é o que acontece num deploy.
  const script = `require(${JSON.stringify(path.join(__dirname, '..', 'lib', 'sessao.js'))});
    const u = require(${JSON.stringify(path.join(__dirname, '..', 'lib', 'sessao.js'))}).usuarioDoToken(${JSON.stringify(token)});
    process.stdout.write(u ? String(u.id) : 'nada');`;
  const saida = execFileSync(process.execPath, ['--no-warnings', '-e', script], { env: process.env }).toString();
  assert.equal(saida, String(admin.id));
});

test('token adulterado não entra', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const [carga, ass] = c.cookie.split('=')[1].split('.');
  const outra = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(carga, 'base64url')), u: admin.id })).toString('base64url');
  c.cookie = 'cm_sessao=' + outra + '.' + ass;
  assert.equal((await c.pedir('GET', '/api/eu')).status, 401);
});

test('trocar a senha derruba as sessões abertas da pessoa', async () => {
  const u = ajuda.criarUsuario({ papel: 'vendedor' });
  const c = await ajuda.entrar(srv.base, u);
  assert.equal((await c.pedir('GET', '/api/eu')).status, 200);
  require('../lib/sessao').trocarSenha(u.id, 'outra-senha-bem-longa');
  assert.equal((await c.pedir('GET', '/api/eu')).status, 401);
});

test('vendedor não cria usuário; admin cria', async () => {
  const v = await ajuda.entrar(srv.base, vendedor);
  const novo = { nome: 'Nova', email: 'nova@teste.com', papel: 'vendedor', senha: 'senha-da-nova-123' };
  assert.equal((await v.pedir('POST', '/api/usuarios', novo)).status, 403);
  const a = await ajuda.entrar(srv.base, admin);
  assert.equal((await a.pedir('POST', '/api/usuarios', novo)).status, 200);
  assert.equal((await a.pedir('POST', '/api/usuarios', novo)).status, 409, 'e-mail repetido');
});

test('freio: depois de 8 erros, o login trava por IP', async () => {
  const c = ajuda.cliente(srv.base, { cabecalhos: { 'x-forwarded-for': '1.2.3.4, 9.9.9.9' } });
  for (let i = 0; i < 8; i++) await c.pedir('POST', '/api/login', { email: vendedor.email, senha: 'errada-errada-' + i });
  const r = await c.pedir('POST', '/api/login', { email: vendedor.email, senha: vendedor.senha });
  assert.equal(r.status, 429);
  // O IP que conta é o último do x-forwarded-for: trocar o primeiro não fura o freio.
  const outro = ajuda.cliente(srv.base, { cabecalhos: { 'x-forwarded-for': '5.5.5.5, 9.9.9.9' } });
  assert.equal((await outro.pedir('POST', '/api/login', { email: vendedor.email, senha: vendedor.senha })).status, 429);
});

test('POST sem JSON é recusado (freio contra formulário de outro site)', async () => {
  const c = await ajuda.entrar(srv.base, admin);
  const r = await c.pedir('POST', '/api/sair', undefined, { 'content-type': 'text/plain' });
  assert.equal(r.status, 415);
});

test('saúde, cabeçalhos de segurança e painel sem script inline', async () => {
  const c = ajuda.cliente(srv.base);
  const s = await c.pedir('GET', '/saude');
  assert.equal(s.status, 200);
  assert.equal(s.dados.ok, true);
  const p = await c.pedir('GET', '/');
  assert.equal(p.status, 200);
  assert.equal(p.headers.get('x-frame-options'), 'DENY');
  assert.match(p.headers.get('content-security-policy'), /script-src 'self'/);
  const a = await c.pedir('GET', '/api/eu');
  assert.equal(a.headers.get('cache-control'), 'no-store');
});

test('rota desconhecida dá 404', async () => {
  const c = await ajuda.entrar(srv.base, admin);
  assert.equal((await c.pedir('GET', '/api/nao-existe')).status, 404);
});
