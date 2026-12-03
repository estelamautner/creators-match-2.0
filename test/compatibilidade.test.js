'use strict';
// O Match: porcentagem de compatibilidade de cada perfil com a campanha e
// "juntar à lista" com vários perfis de uma vez, sem pular a aprovação.
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const compat = require('../lib/compatibilidade');
const rodada = require('../lib/rodada');

delete process.env.ANTHROPIC_API_KEY;   // frescor por palavras e porquê pelo código, sem rede

let srv, ana, bia, id, c;
before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  ana = ajuda.criarUsuario({ papel: 'vendedor' });
  bia = ajuda.criarUsuario({ papel: 'vendedor' });
  id = campanhas.criar(semente.CAMPANHA_EXEMPLO, ana);
  c = campanhas.ler(id);
});
after(() => srv.fechar());

test('a porcentagem é a mesma nota da lista, com os componentes e os pesos', () => {
  const r = compat.ranking(c, { min: 0 });
  assert.ok(r.analisados > 0);
  for (const i of r.itens) {
    const k = i.componentes;
    const esperado = match.PESOS.nicho * k.nicho + match.PESOS.marca * k.marca + match.PESOS.engajamento * k.engajamento + match.PESOS.atividade * k.atividade;
    assert.ok(Math.abs(i.pct - esperado) <= 1, `${i.criador.handle}: ${i.pct} contra ${esperado}`);
    assert.ok(i.pct >= 0 && i.pct <= 100);
  }
  // ordenado do maior para o menor
  assert.deepEqual(r.itens.map(i => i.pct), [...r.itens.map(i => i.pct)].sort((a, b) => b - a));
});

test('filtro por porcentagem mínima e contagem por faixa batem', () => {
  const r80 = compat.ranking(c, { min: 80, porPagina: 200 });
  assert.ok(r80.itens.every(i => i.pct >= 80));
  assert.equal(r80.total, r80.faixas[80]);
  assert.ok(r80.faixas[90] <= r80.faixas[80] && r80.faixas[80] <= r80.faixas[70]);
});

test('quem não pode ser contatado nunca aparece como apto, mas aparece com o motivo se pedir para ver', () => {
  const todos = compat.ranking(c, { todos: true, porPagina: 200 });
  const naoContatar = todos.itens.filter(i => i.requisitos.some(r => r.id === 'nao_contatar' && !r.ok));
  assert.ok(naoContatar.length > 0);
  assert.ok(naoContatar.every(i => !i.pode));
  const aptos = compat.ranking(c, { porPagina: 200 });
  assert.ok(!aptos.itens.some(i => naoContatar.some(n => n.criador.id === i.criador.id)));
});

test('o caso do brief: quem mudou para games aparece avisado no ranking e é barrado ao juntar', async () => {
  const r = compat.ranking(c, { min: 85, porPagina: 200 });
  const suspeitos = r.itens.filter(i => i.requisitos.some(x => x.id === 'frescor'));
  assert.equal(suspeitos.length, 5);
  const limpos = r.itens.filter(i => !i.requisitos.some(x => x.id === 'frescor')).slice(0, 3);
  const naoContatar = compat.ranking(c, { todos: true, porPagina: 200 }).itens.find(i => !i.pode);
  const ids = [...suspeitos, ...limpos].map(i => i.criador.id).concat(naoContatar.criador.id);

  const cli = await ajuda.entrar(srv.base, ana);
  assert.equal((await cli.pedir('POST', '/api/campanha/juntar', { id, criadores: ids })).status, 200);
  const fim = await rodada.esperar('busca:' + id);
  assert.equal(fim.resultado.juntados, 3);
  assert.equal(fim.resultado.barrados_frescor, 5);
  assert.equal(fim.resultado.recusados.length, 1);
  const itens = match.lista(id);
  assert.equal(itens.filter(i => i.decisao === 'pendente').length, 3, 'entram como a decidir: a aprovação continua humana');
  assert.ok(itens.filter(i => i.decisao === 'pendente').every(i => /escolhido à mão no Match/.test(i.motivo) && i.porque));
  // quem já está na lista não pode ser juntado de novo
  assert.equal(compat.calcular(c, { ids: [limpos[0].criador.id] })[0].pode, false);
});

test('ficha: quanto o perfil bate com cada campanha aberta, só as que a pessoa vê', async () => {
  const helena = db.prepare("SELECT id FROM criadores WHERE handle LIKE 'helenareis_fic%'").get().id;
  const daAna = await ajuda.entrar(srv.base, ana);
  const r = (await daAna.pedir('GET', '/api/criador/match?id=' + helena)).dados;
  assert.ok(r.campanhas.some(x => x.campanha.id === id && x.pct >= 90));
  const daBia = await ajuda.entrar(srv.base, bia);
  assert.ok(!(await daBia.pedir('GET', '/api/criador/match?id=' + helena)).dados.campanhas.some(x => x.campanha.id === id));
  assert.equal((await daBia.pedir('GET', '/api/campanha/match?id=' + id)).status, 403);
});
