'use strict';
// O mesmo caso do brief sem chave do modelo: o frescor relê por palavras e o
// porquê vem do código. O painel tem que funcionar inteiro sem gastar nada.
require('./ajuda');
delete process.env.ANTHROPIC_API_KEY;
const { test } = require('node:test');
const assert = require('node:assert/strict');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const briefing = require('../lib/briefing');
const { dataBR } = require('../lib/datas');

test('sem modelo: 18 servem, 5 barrados pelo frescor por palavras, porquê do código', async () => {
  semente.popular();
  const grupos = {};
  for (const c of semente.gerar({ hoje: dataBR() })) (grupos[c.grupo] = grupos[c.grupo] || []).push(c.handle);
  const id = campanhas.criar(semente.CAMPANHA_EXEMPLO, null);
  const r = await match.rodar(id, {});
  assert.equal(r.servem, 18);
  assert.equal(r.barrados_frescor, 5);
  const lista = match.lista(id);
  assert.deepEqual(lista.filter(i => i.frescor === 'mudou').map(i => i.handle).sort(), [...grupos.mudou_para_games].sort());
  assert.ok(lista.filter(i => i.frescor === 'ok').every(i => i.porque_origem === 'codigo' && i.citacoes.length >= 1));
});

test('sem modelo: critérios do texto por palavras', async () => {
  const r = await briefing.criteriosDoTexto('Precisamos de 15 influenciadores de skincare, 2 mil a 10 mil seguidores.');
  assert.equal(r.origem, 'palavras');
  assert.deepEqual(r.sugestao.nichos, ['skincare']);
  assert.equal(r.sugestao.quantidade, 15);
  assert.deepEqual([r.sugestao.seguidores_min, r.sugestao.seguidores_max], [2000, 10000]);
});
