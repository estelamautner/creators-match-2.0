'use strict';
require('./ajuda');
process.env.ESPERA_RETRY_MS = '5';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const simulador = require('./simulador');
const orcamento = require('../lib/orcamento');
const claude = require('../lib/claude');
const { db } = require('../lib/db');

const sim = simulador.instalar();

test('preço por faixa do Haiku 5.5, cache pelo preço certo e lote pela metade', () => {
  const baixo = orcamento.custoDe('claude-haiku-5-5', { input_tokens: 50000, output_tokens: 1000 });
  assert.equal(+baixo.usd.toFixed(6), +(50000 * 0.10 / 1e6 + 1000 * 0.50 / 1e6).toFixed(6));
  // Acima de 100 mil tokens, o pedido inteiro vai para a faixa alta.
  const alto = orcamento.custoDe('claude-haiku-5-5', { input_tokens: 150000, output_tokens: 1000 });
  assert.equal(+alto.usd.toFixed(6), +(150000 * 0.50 / 1e6 + 1000 * 2.50 / 1e6).toFixed(6));
  // Cache: a faixa conta entrada + leitura + escrita.
  const cache = orcamento.custoDe('claude-sonnet-5-5', { input_tokens: 1000, output_tokens: 0, cache_read_input_tokens: 10000, cache_creation_input_tokens: 2000 });
  assert.equal(+cache.usd.toFixed(6), +((1000 * 2 + 10000 * 0.10 + 2000 * 2.5) / 1e6).toFixed(6));
  const lote = orcamento.custoDe('claude-haiku-5-5', { input_tokens: 2000, output_tokens: 300 }, true);
  assert.equal(+lote.usd.toFixed(8), +((2000 * 0.10 + 300 * 0.50) * 0.5 / 1e6).toFixed(8));
});

test('pior caso: bytes do pedido mais 500, saída inteira, e modelo desconhecido pelo preço mais alto', () => {
  const p = { model: 'claude-opus-5-5', max_tokens: 1000, messages: [{ role: 'user', content: 'x'.repeat(1000) }] };
  const bytes = Buffer.byteLength(JSON.stringify(p)) + 500;
  assert.equal(+orcamento.piorCaso(p).toFixed(8), +((bytes * 4 + 1000 * 20) / 1e6).toFixed(8));
  assert.ok(orcamento.piorCaso({ ...p, model: 'modelo-novo-x' }) > orcamento.piorCaso(p));
  const comCache = { ...p, model: 'claude-haiku-5-5', system: [{ type: 'text', text: 'abc', cache_control: { type: 'ephemeral' } }] };
  const bc = Buffer.byteLength(JSON.stringify(comCache)) + 500;
  assert.equal(+orcamento.piorCaso(comCache).toFixed(8), +((bc * 0.125 + 1000 * 0.5) / 1e6).toFixed(8), 'com cache, a entrada vale como escrita');
});

test('a chamada grava o custo real e o livro por uso e por campanha', async () => {
  const antes = orcamento.situacao().usd;
  const r = await claude.pedirJSON({ tarefa: 'classificacao', sistema: 'TAREFA: eco', usuario: 'oi', maxTokens: 100, uso: 'teste', campanhaId: 7 });
  assert.deepEqual(r.json, { ok: true });
  const s = orcamento.situacao();
  assert.ok(s.usd > antes);
  assert.ok(s.por_uso.teste > 0);
  assert.ok(s.por_campanha['7'] > 0);
  const params = sim.chamadas.at(-1);
  assert.equal(params.output_config, undefined, 'sem schema nem effort, não manda output_config');
  assert.deepEqual(params.system[0].cache_control, { type: 'ephemeral' }, 'instrução fixa vai em cache');
});

test('saída estruturada vai no output_config, com effort', async () => {
  const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
  await claude.pedirJSON({ tarefa: 'porque', sistema: 'TAREFA: eco', usuario: 'oi', schema, effort: 'low', uso: 'teste' });
  const p = sim.chamadas.at(-1);
  assert.deepEqual(p.output_config, { format: { type: 'json_schema', schema }, effort: 'low' });
  assert.equal(p.model, 'claude-sonnet-5-5');
});

test('429 é tentado de novo; recusa do modelo vira erro do item', async () => {
  sim.falhar = { status: 429, vezes: 1 };
  const r = await claude.pedirJSON({ tarefa: 'classificacao', sistema: 'TAREFA: eco', usuario: 'oi', uso: 'teste' });
  assert.deepEqual(r.json, { ok: true });
  sim.modos.add('recusa');
  await assert.rejects(claude.pedirJSON({ tarefa: 'classificacao', sistema: 'TAREFA: eco', usuario: 'oi', uso: 'teste' }), /recusou/);
  simulador.zerar();
});

test('chamada que estoura o tempo é cobrada pelo pior caso', async () => {
  sim.atraso = 300;
  const params = claude.montarParams({ tarefa: 'convite', sistema: 'TAREFA: eco', usuario: 'oi', maxTokens: 500 });
  const antes = orcamento.situacao().usd;
  await assert.rejects(orcamento.chamar(params, { uso: 'teste', timeoutMs: 30 }), /não respondeu a tempo/);
  const depois = orcamento.situacao();
  assert.equal(+(depois.usd - antes).toFixed(6), +orcamento.piorCaso(params).toFixed(6));
  assert.ok(depois.por_uso['sem resposta (pior caso)'] > 0);
  simulador.zerar();
});

test('lote: reserva gravada até os resultados, custo real com desconto, reserva liberada', async () => {
  const pedidos = [1, 2, 3].map(i => ({ custom_id: 'c' + i, params: claude.montarParams({ tarefa: 'classificacao', sistema: 'TAREFA: eco', usuario: 'perfil ' + i, maxTokens: 200 }) }));
  sim.loteEmAndamento = true;
  const env = await orcamento.enviarLote(pedidos, { tipo: 'classificacao' });
  assert.equal(env.itens, 3);
  assert.ok(orcamento.situacao().reservado_lotes > 0, 'a reserva aparece');
  const pendente = await orcamento.conferirLote(env.id_lote, { uso: 'classificacao' });
  assert.equal(pendente.pronto, false);
  sim.loteEmAndamento = false;
  const antes = orcamento.situacao().usd;
  const fim = await orcamento.conferirLote(env.id_lote, { uso: 'classificacao' });
  assert.equal(fim.pronto, true);
  assert.equal(fim.resultados.length, 3);
  assert.ok(fim.resultados.every(r => r.ok));
  const s = orcamento.situacao();
  assert.equal(s.reservado_lotes, 0, 'reserva liberada');
  assert.ok(s.usd > antes && s.usd - antes < env.reserva_usd, 'custo real abaixo da reserva');
  assert.equal(db.prepare('SELECT status FROM lotes_ia WHERE id_lote = ?').get(env.id_lote).status, 'concluido');
  assert.equal((await orcamento.conferirLote(env.id_lote)).ja_conferido, true);
});

test('sem chave, as funções de modelo ficam desligadas', async () => {
  const chave = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(claude.disponivel(), false);
  await assert.rejects(claude.pedirJSON({ tarefa: 'classificacao', sistema: 'TAREFA: eco', usuario: 'oi' }), /Sem ANTHROPIC_API_KEY/);
  process.env.ANTHROPIC_API_KEY = chave;
});

test('teste da chave no boot não gasta nada', async () => {
  const antes = orcamento.situacao().chamadas;
  const c = await orcamento.verificarChave('claude-haiku-5-5');
  assert.equal(c.ok, true);
  assert.equal(orcamento.situacao().chamadas, antes);
});
