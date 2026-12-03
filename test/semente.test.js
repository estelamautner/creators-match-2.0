'use strict';
require('./ajuda');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const criadores = require('../lib/criadores');
const campanhas = require('../lib/campanhas');

test('a semente é determinística e reproduz o caso do brief', () => {
  const a = semente.gerar({ hoje: '2026-11-26' });
  const b = semente.gerar({ hoje: '2026-11-26' });
  assert.equal(a.length, 2000);
  assert.deepEqual(a.map(c => c.handle).slice(0, 50), b.map(c => c.handle).slice(0, 50));
  const grupos = a.reduce((g, c) => ((g[c.grupo] = (g[c.grupo] || 0) + 1), g), {});
  assert.equal(grupos.serve, 18);
  assert.equal(grupos.mudou_para_games, 5);
  assert.ok(a.every(c => /_fic\d{4}$/.test(c.handle) && c.email.endsWith('@exemplo.test')), 'dado claramente inventado');
  assert.ok(a.every(c => c.grupo !== 'geral' || !c.rotulos.some(r => r.nicho === 'moda_sustentavel')), 'ninguém fora do caso cai no nicho do caso');
});

test('popular grava tudo, é idempotente e cria a campanha de exemplo', () => {
  const r = semente.popular();
  assert.equal(r.criadores, 2000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM criadores').get().n, 2000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM posts').get().n, 2000 * 12);
  assert.ok(semente.popular().ja_existia);
  const parados = db.prepare("SELECT count(*) AS n FROM criadores WHERE saude = 'parado'").get().n;
  assert.ok(parados >= 2);
  const semClassificar = db.prepare("SELECT count(*) AS n FROM criadores WHERE classificacao_status = ''").get().n;
  assert.ok(semClassificar >= 250 && semClassificar <= 340, 'cerca de 300 sem classificação: ' + semClassificar);
  const id = campanhas.criarExemplo();
  assert.ok(id);
  assert.equal(campanhas.criarExemplo(), null, 'uma vez só');
  const c = campanhas.ler(id);
  assert.deepEqual(c.criterios.nichos, ['moda_sustentavel']);
  assert.equal(c.meta, 30);
});

test('semente não entra numa base real', () => {
  criadores.importar([{ handle: 'pessoa.real', nome: 'Real' }]);
  db.prepare("DELETE FROM criadores WHERE origem = 'semente'").run();
  assert.throws(() => semente.popular(), /criadores reais/);
});
