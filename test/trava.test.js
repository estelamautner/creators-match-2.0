'use strict';
const ajuda = require('./ajuda');
process.env.TETO_GASTO_USD = '0.05';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');
const simulador = require('./simulador');
const orcamento = require('../lib/orcamento');
const claude = require('../lib/claude');
const trava = require('../lib/trava');

const sim = simulador.instalar();
// Cada chamada custa de verdade mais ou menos US$ 0,015 no Opus 5.5.
sim.usage = { input_tokens: 800, output_tokens: 600 };
const pedir = () => claude.pedirJSON({ tarefa: 'convite', sistema: 'TAREFA: eco', usuario: 'oi', maxTokens: 1000, uso: 'teste' });

let srv;
after(() => srv && srv.fechar());

test('o teto nunca é ultrapassado, nem com chamadas ao mesmo tempo', async () => {
  sim.atraso = 20;
  const resultados = await Promise.allSettled(Array.from({ length: 30 }, pedir));
  const ok = resultados.filter(r => r.status === 'fulfilled').length;
  const recusadas = resultados.filter(r => r.status === 'rejected' && r.reason.status === 402).length;
  assert.ok(ok >= 1, 'alguma passou');
  assert.ok(recusadas >= 1, 'as que não cabiam foram recusadas');
  assert.ok(orcamento.situacao().usd <= 0.05, 'gasto ' + orcamento.situacao().usd);
  // Uma a uma, até não caber mais.
  for (let i = 0; i < 20; i++) { try { await pedir(); } catch (e) { assert.ok(e.teto || e.trava, e.message); break; } }
  assert.ok(orcamento.situacao().usd <= 0.05);
  sim.atraso = 0;
});

test('perto do teto, a trava total liga e fica gravada no banco', async () => {
  assert.equal(trava.ativa(), true);
  await assert.rejects(pedir(), e => e.status === 423 || e.status === 402);
  // Outro processo, mesmo banco: a trava continua (é o que acontece num deploy).
  const caminho = path.join(__dirname, '..', 'lib', 'trava.js');
  const saida = execFileSync(process.execPath, ['--no-warnings', '-e', `process.stdout.write(String(require(${JSON.stringify(caminho)}).ativa()))`], { env: process.env }).toString();
  assert.equal(saida, 'true');
});

test('com a trava, o fetch global recusa a internet e as rotas que geram respondem 423', async () => {
  trava.instalarBloqueio();
  await assert.rejects(fetch('https://api.anthropic.com/v1/models/x'), /TRAVA TOTAL/);
  srv = await ajuda.subirServidor();
  const admin = ajuda.criarUsuario({ papel: 'admin' });
  const c = await ajuda.entrar(srv.base, admin);   // localhost continua passando
  const o = await c.pedir('GET', '/api/orcamento');
  assert.equal(o.status, 200);
  assert.equal(o.dados.trava.ativa, true);
});

test('aumentar o teto destrava', () => {
  process.env.TETO_GASTO_USD = '5';
  assert.equal(trava.ativa(), false);
});
