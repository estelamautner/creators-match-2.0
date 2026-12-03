'use strict';
const ajuda = require('./ajuda');
delete process.env.ANTHROPIC_API_KEY;   // a validação não depende do modelo
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const rodada = require('../lib/rodada');

let srv, vendedor, gestor, id, itens;
before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  vendedor = ajuda.criarUsuario({ papel: 'vendedor' });
  gestor = ajuda.criarUsuario({ papel: 'gestor' });
  id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 6 } }, vendedor);
  await match.rodar(id, { usuarioId: vendedor.id });
  itens = match.lista(id).filter(i => i.frescor === 'ok');
});
after(() => srv.fechar());

test('aprovar registra quem decidiu e muda a campanha para convidando', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const r = await c.pedir('POST', '/api/lista/decidir', { item_id: itens[0].id, decisao: 'aprovado' });
  assert.equal(r.status, 200);
  assert.equal(r.dados.item.decidido_por, vendedor.id);
  assert.equal(campanhas.ler(id).status, 'convidando');
});

test('corrigir exige motivo; correção de nicho vira rótulo humano e tira o nome do nicho', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  assert.equal((await c.pedir('POST', '/api/lista/decidir', { item_id: itens[1].id, decisao: 'corrigido' })).status, 400);
  const r = await c.pedir('POST', '/api/lista/decidir', { item_id: itens[1].id, decisao: 'corrigido', campo: 'nicho', nicho_correto: 'moda', motivo: 'é moda comum, não sustentável' });
  assert.equal(r.status, 200);
  const rot = Object.fromEntries(db.prepare('SELECT nicho, confianca, origem FROM criador_nichos WHERE criador_id = ?').all(itens[1].criador_id).map(x => [x.nicho, x]));
  assert.deepEqual([rot.moda_sustentavel.origem, rot.moda_sustentavel.confianca], ['humano', 0]);
  assert.deepEqual([rot.moda.origem, rot.moda.confianca], ['humano', 100]);
  const outra = campanhas.criar(semente.CAMPANHA_EXEMPLO, vendedor);
  assert.ok(!match.buscarCandidatos(campanhas.ler(outra)).some(x => x.id === itens[1].criador_id), 'o erro não volta na próxima campanha');
});

test('escalar vai para o gestor, que decide mesmo sem ser dono da campanha', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  assert.equal((await c.pedir('POST', '/api/lista/decidir', { item_id: itens[2].id, decisao: 'escalado', motivo: 'tem dúvida de marca' })).status, 400, 'sem gestor');
  const r = await c.pedir('POST', '/api/lista/decidir', { item_id: itens[2].id, decisao: 'escalado', para: gestor.id, motivo: 'já fez parceria com concorrente?' });
  assert.equal(r.status, 200);
  const g = await ajuda.entrar(srv.base, gestor);
  const fila = await g.pedir('GET', '/api/escalados');
  assert.equal(fila.dados.itens.length, 1);
  assert.equal(fila.dados.itens[0].de, vendedor.nome);
  assert.equal((await g.pedir('POST', '/api/lista/decidir', { item_id: itens[2].id, decisao: 'aprovado' })).status, 200);
});

test('barrado pelo frescor só é aprovado com motivo', async () => {
  // Os 5 que mudaram para games foram barrados na rodada do before().
  const barrado = match.lista(id).find(i => i.frescor === 'mudou');
  assert.ok(barrado, 'há barrado pelo frescor');
  const c = await ajuda.entrar(srv.base, vendedor);
  assert.equal((await c.pedir('POST', '/api/lista/decidir', { item_id: barrado.id, decisao: 'aprovado' })).status, 400);
  assert.equal((await c.pedir('POST', '/api/lista/decidir', { item_id: barrado.id, decisao: 'aprovado', motivo: 'conversei e ela volta a postar moda' })).status, 200);
});

test('lista inteira decidida marca a hora da aprovação; histórico mostra quem fez', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  for (const i of itens.slice(3)) await c.pedir('POST', '/api/lista/decidir', { item_id: i.id, decisao: i === itens[3] ? 'descartado' : 'aprovado', motivo: i === itens[3] ? 'perfil de loja' : '' });
  assert.ok(campanhas.ler(id).lista_aprovada_em);
  const h = await c.pedir('GET', '/api/campanha/historico?id=' + id);
  assert.ok(h.dados.eventos.length >= 6);
  assert.ok(h.dados.eventos.every(e => e.usuario_nome));
});

test('pedir mais nomes traz só quem ainda não está na lista', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const antes = new Set(match.lista(id).map(i => i.criador_id));
  const r = await c.pedir('POST', '/api/campanha/mais-nomes', { id, quantidade: 4 });
  assert.equal(r.status, 200);
  const fim = await rodada.esperar('busca:' + id);
  assert.equal(fim.resultado.servem, 4);
  const novos = match.lista(id).filter(i => i.rodada === fim.resultado.rodada);
  assert.ok(novos.every(i => !antes.has(i.criador_id)));
});
