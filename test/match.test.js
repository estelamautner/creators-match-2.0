'use strict';
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const simulador = require('./simulador');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const briefing = require('../lib/briefing');
const rodada = require('../lib/rodada');
const { dataBR } = require('../lib/datas');

const sim = simulador.instalar();
const grupos = {};
for (const c of semente.gerar({ hoje: dataBR() })) (grupos[c.grupo] = grupos[c.grupo] || []).push(c.handle);

let srv, vendedor, idCampanha;
before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  vendedor = ajuda.criarUsuario({ papel: 'vendedor' });
  idCampanha = campanhas.criar(semente.CAMPANHA_EXEMPLO, vendedor);
});
after(() => srv.fechar());

test('o caso do brief: 30 pedidos, 18 servem, os 5 que viraram games são barrados', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const r = await c.pedir('POST', '/api/campanha/buscar', { id: idCampanha });
  assert.equal(r.status, 200);
  assert.equal(r.dados.iniciado, true);
  const fim = await rodada.esperar('busca:' + idCampanha);
  assert.equal(fim.erro, undefined, fim.erro);
  const resumo = fim.resultado;
  assert.equal(resumo.pedidos, 30);
  assert.equal(resumo.servem, 18, 'lista honesta: não completa com nome fraco');
  assert.equal(resumo.barrados_frescor, 5);

  const lista = (await c.pedir('GET', '/api/campanha/lista?id=' + idCampanha)).dados.itens;
  const servem = lista.filter(i => i.frescor === 'ok').map(i => i.handle).sort();
  const barrados = lista.filter(i => i.frescor === 'mudou');
  assert.deepEqual(servem, [...grupos.serve].sort(), 'exatamente os 18 que servem');
  assert.deepEqual(barrados.map(i => i.handle).sort(), [...grupos.mudou_para_games].sort());
  assert.ok(barrados.every(i => /Games/.test(i.frescor_motivo) && i.decisao === 'descartado'), barrados[0] && barrados[0].frescor_motivo);
  for (const g of ['sem_consentimento_contato', 'nao_contatar', 'parado', 'acima_da_faixa', 'a_conferir']) {
    assert.ok(!lista.some(i => grupos[g].includes(i.handle)), g + ' fica fora');
  }
});

test('a lista honesta mostra o que afrouxar e quantos nomes cada afrouxamento traz', () => {
  const r = campanhas.ler(idCampanha).resumo_busca;
  const por = Object.fromEntries(r.afrouxamentos.map(a => [a.id, a.extra]));
  assert.equal(por.faixa, grupos.acima_da_faixa.length);
  assert.equal(por.a_conferir, grupos.a_conferir.length);
  assert.ok(por.vizinhos >= 80, 'nichos vizinhos: ' + por.vizinhos);
  assert.equal(por.local, undefined, 'sem filtro de local, não há o que tirar');
});

test('cada nome tem porquê com post que existe, e a nota mostra os componentes', () => {
  const lista = match.lista(idCampanha).filter(i => i.frescor === 'ok');
  for (const i of lista) {
    const ids = new Set(db.prepare('SELECT post_id FROM posts WHERE criador_id = ?').all(i.criador_id).map(p => p.post_id));
    assert.ok(i.porque.length > 10);
    assert.ok(i.citacoes.length >= 1 && i.citacoes.every(id => ids.has(id)));
    assert.ok(['nicho', 'marca', 'engajamento', 'atividade', 'total'].every(k => typeof i.componentes[k] === 'number'));
  }
  // Quem tem parceria paga com a marca de referência fica no topo.
  const topo = lista.slice(0, 2);
  assert.ok(topo.every(i => i.componentes.marca === 100), JSON.stringify(topo.map(i => i.componentes)));
});

test('afrouxamento escolhido pelo vendedor traz os nomes da faixa ampliada', async () => {
  const r = await match.rodar(idCampanha, { usuarioId: vendedor.id, afrouxamento: 'faixa', limite: 12 });
  assert.equal(r.rodada, 2);
  assert.equal(r.servem, grupos.acima_da_faixa.length);
  const novos = match.lista(idCampanha).filter(i => i.rodada === 2).map(i => i.handle).sort();
  assert.deepEqual(novos, [...grupos.acima_da_faixa].sort());
});

test('meta pequena: para quando a lista enche, sem afrouxamento', async () => {
  const id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 5 } }, vendedor);
  const r = await match.rodar(id, { usuarioId: vendedor.id });
  assert.equal(r.servem, 5);
  assert.deepEqual(r.afrouxamentos, []);
});

test('porquê com citação inventada cai para o porquê do código', async () => {
  sim.modos.add('citacao_falsa');
  const id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 3 } }, vendedor);
  await match.rodar(id, { usuarioId: vendedor.id });
  const itens = match.lista(id).filter(i => i.frescor === 'ok');
  assert.ok(itens.length === 3 && itens.every(i => i.porque_origem === 'codigo' && /citou post que não existe/.test(i.motivo)));
  simulador.zerar();
});

test('vendedor não mexe na campanha de outro vendedor', async () => {
  const outro = ajuda.criarUsuario({ papel: 'vendedor' });
  const c = await ajuda.entrar(srv.base, outro);
  assert.equal((await c.pedir('GET', '/api/campanha/lista?id=' + idCampanha)).status, 403);
  assert.equal((await c.pedir('POST', '/api/campanha/buscar', { id: idCampanha })).status, 403);
});

test('critérios a partir do texto do briefing voltam como sugestão', async () => {
  const r = await briefing.criteriosDoTexto('Queremos 20 criadores de moda sustentável e brechó, de 5 mil a 30 mil seguidores.');
  assert.equal(r.origem, 'modelo');
  assert.ok(r.sugestao.nichos.includes('moda_sustentavel'));
  assert.equal(r.sugestao.quantidade, 20);
  assert.deepEqual([r.sugestao.seguidores_min, r.sugestao.seguidores_max], [5000, 30000]);
  assert.equal(sim.chamadas.at(-1).model, 'claude-sonnet-5-5');
});

test('o briefing enviado na criação fica salvo no rascunho para revisão', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const texto = 'Convidar creators de moda sustentável de São Paulo para visitar a loja.';
  const novo = await c.pedir('POST', '/api/campanhas', { marca: 'Brechó Humano', titulo: 'Nova coleção', briefing: texto });
  assert.equal(novo.status, 200);
  const { campanha } = (await c.pedir('GET', '/api/campanha?id=' + novo.dados.id)).dados;
  assert.equal(campanha.briefing, texto);
  assert.equal(campanha.status, 'rascunho');
  assert.deepEqual(campanha.criterios, {});
});

test('critérios inválidos são recusados com a lista de problemas', () => {
  assert.throws(() => briefing.validarCriterios({ nichos: ['nao_existe'], seguidores_min: 9, seguidores_max: 1, quantidade: 0 }),
    e => e.status === 400 && e.extra.problemas.length === 3);
});
