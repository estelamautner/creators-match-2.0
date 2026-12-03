'use strict';
const ajuda = require('./ajuda');
process.env.CLASSIFICAR_LOTE_MAX = '100';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const simulador = require('./simulador');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const prefiltro = require('../lib/prefiltro');
const classificador = require('../lib/classificador');
const orcamento = require('../lib/orcamento');

const sim = simulador.instalar();
let srv, gestor;
before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  gestor = ajuda.criarUsuario({ papel: 'gestor' });
});
after(() => srv.fechar());

const nichosDe = id => db.prepare('SELECT * FROM criador_nichos WHERE criador_id = ? ORDER BY confianca DESC').all(id);

test('pré-filtro: expressão pesa mais que palavra solta, e hashtag conta', () => {
  assert.equal(prefiltro.nichosDoTexto('Slow fashion na prática: montei dez looks com as mesmas peças.')[0].nicho, 'moda_sustentavel');
  assert.equal(prefiltro.nichosDoTexto('Live jogando o jogo novo hoje #gamer #gameplay')[0].nicho, 'games');
  assert.equal(prefiltro.nichosDoTexto('competição de bolo')[0].nicho, 'gastronomia', '"pet" dentro de "competição" não conta');
  assert.deepEqual(prefiltro.nichosDoTexto('bom dia, tudo bem?'), []);
});

test('sem material, não classifica e não gasta', async () => {
  const c = classificador.pendentes(1)[0];
  db.prepare('DELETE FROM posts WHERE criador_id = ? AND id NOT IN (SELECT id FROM posts WHERE criador_id = ? LIMIT 2)').run(c.id, c.id);
  const antes = sim.chamadas.length;
  const r = await classificador.classificarUm(c.id);
  assert.equal(r.status, 'sem_material');
  assert.equal(sim.chamadas.length, antes, 'não chamou o modelo');
});

test('sem consentimento de IA, ninguém lê', async () => {
  const c = db.prepare('SELECT id FROM criadores WHERE escopo_ia = 0 LIMIT 1').get();
  assert.ok(c);
  assert.ok(!classificador.pendentes(5000).some(p => p.id === c.id));
  await assert.rejects(classificador.classificarUm(c.id), /não consentiu/);
});

test('o pedido leva o material marcado como texto de terceiro, sem contato', () => {
  const c = classificador.pendentes(1)[0];
  const p = classificador.parametros(c, classificador.postsDe(c.id));
  const texto = p.messages[0].content;
  assert.match(texto, /<material_do_criador>/);
  assert.ok(!texto.includes(c.email) && !(c.whatsapp && texto.includes(c.whatsapp)), 'e-mail e telefone nunca vão para o modelo');
  assert.match(p.system[0].text, /ignore/);
  assert.equal(p.model, 'claude-haiku-5-5');
  assert.equal(p.output_config.format.type, 'json_schema');
});

test('lote: acima do limite pede confirmação com o custo estimado', async () => {
  const r = await ajuda.entrar(srv.base, gestor).then(c => c.pedir('POST', '/api/classificacao/lote', { limite: 150 }));
  assert.equal(r.status, 409);
  assert.equal(r.dados.precisa_confirmar, true);
  assert.ok(r.dados.estimativa.usd_total > 0);
  assert.equal(r.dados.estimativa.base, 'estimado');
});

test('lote: envia, confere e grava rótulos com prova que existe', async () => {
  const c = await ajuda.entrar(srv.base, gestor);
  const env = await c.pedir('POST', '/api/classificacao/lote', { limite: 60 });
  assert.equal(env.status, 200);
  assert.equal(env.dados.enviados, 60);
  assert.equal(db.prepare("SELECT count(*) AS n FROM criadores WHERE classificacao_status = 'em_lote'").get().n, 60);
  const conf = await c.pedir('POST', '/api/classificacao/conferir', {});
  assert.equal(conf.dados.classificados, 60);
  const um = db.prepare("SELECT id FROM criadores WHERE classificacao_status = 'ok' AND id IN (SELECT criador_id FROM criador_nichos WHERE origem = 'modelo' AND classificado_em > datetime('now', '-1 hour'))").get();
  const rot = nichosDe(um.id);
  const ids = new Set(classificador.postsDe(um.id).map(p => p.post_id));
  assert.ok(rot.length >= 1);
  assert.ok(rot.every(r => JSON.parse(r.prova).every(p => ids.has(p))), 'toda prova é um post guardado');
  assert.equal(orcamento.situacao().reservado_lotes, 0);
  assert.ok(orcamento.situacao().por_uso.classificacao > 0);
});

test('prova inventada pelo modelo é descartada, e nicho sem prova não entra', async () => {
  sim.modos.add('prova_inventada');
  const c = classificador.pendentes(1)[0];
  const r = await classificador.classificarUm(c.id);
  assert.ok(r.nichos.every(n => n.prova.length && !n.prova.includes('post_que_nao_existe')));
  simulador.zerar();
});

test('rótulo humano nunca é sobrescrito pela classificação', async () => {
  const c = db.prepare("SELECT c.id, n.nicho FROM criadores c JOIN criador_nichos n ON n.criador_id = c.id WHERE c.escopo_ia = 1 AND n.confianca >= 70 LIMIT 1").get();
  classificador.rotuloHumano(c.id, c.nicho, false, gestor.id, 'não é deste nicho');
  await classificador.classificarUm(c.id);
  const r = db.prepare('SELECT * FROM criador_nichos WHERE criador_id = ? AND nicho = ?').get(c.id, c.nicho);
  assert.equal(r.origem, 'humano');
  assert.equal(r.confianca, 0);
});

test('sem chave, classifica por palavras com confiança limitada', async () => {
  const chave = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  const c = await ajuda.entrar(srv.base, gestor);
  const r = await c.pedir('POST', '/api/classificacao/palavras', { limite: 50 });
  assert.equal(r.status, 200);
  assert.ok(r.dados.ok >= 40, JSON.stringify(r.dados));
  const max = db.prepare("SELECT max(confianca) AS m FROM criador_nichos WHERE origem = 'palavras'").get().m;
  assert.ok(max <= 70);
  process.env.ANTHROPIC_API_KEY = chave;
  const s = await c.pedir('GET', '/api/classificacao');
  assert.ok(s.dados.por_origem.palavras >= 40);
});
