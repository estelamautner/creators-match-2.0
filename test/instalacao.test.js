'use strict';
// Primeira instalação: o primeiro admin nasce pelo navegador, com o código
// de uso único do log, e a rota morre assim que existe um usuário.
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const instalacao = require('../lib/instalacao');

let srv, codigo;
before(async () => { srv = await ajuda.subirServidor(); codigo = instalacao.iniciar(); });
after(() => srv.fechar());

const dados = extra => ({ nome: 'Dona', email: 'dona@teste.com', senha: 'senha-de-teste-123', assinatura: 'Dona, da Agência', ...extra });

test('sem usuário, o painel pede instalação; código errado é recusado', async () => {
  const c = ajuda.cliente(srv.base);
  assert.equal((await c.pedir('GET', '/api/instalacao')).dados.precisa, true);
  assert.equal((await c.pedir('POST', '/api/instalacao', dados({ codigo: 'errado' }))).status, 403);
});

test('código certo cria o admin, já entra, e a rota não aceita mais nada', async () => {
  const c = ajuda.cliente(srv.base);
  const r = await c.pedir('POST', '/api/instalacao', dados({ codigo }));
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  assert.equal(r.dados.usuario.papel, 'admin');
  assert.equal((await c.pedir('GET', '/api/eu')).status, 200);
  const outro = ajuda.cliente(srv.base);
  assert.equal((await outro.pedir('GET', '/api/instalacao')).dados.precisa, false);
  assert.equal((await outro.pedir('POST', '/api/instalacao', dados({ codigo, email: 'intruso@teste.com' }))).status, 409);
});
