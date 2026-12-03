'use strict';
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const simulador = require('./simulador');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const validacao = require('../lib/validacao');
const convites = require('../lib/convites');
const impacto = require('../lib/impacto');
const { dataBR } = require('../lib/datas');

simulador.instalar();
let srv, vendedor, id;
before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  vendedor = ajuda.criarUsuario({ papel: 'vendedor', assinatura: 'Bia, da Agência Exemplo' });
  id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 3 } }, vendedor);
  await match.rodar(id, { usuarioId: vendedor.id });
  for (const i of match.lista(id).filter(x => x.frescor === 'ok')) validacao.decidir(i.id, { decisao: 'aprovado' }, vendedor);
  await convites.prepararTodos(id, vendedor);
  for (const cv of db.prepare('SELECT id FROM convites WHERE campanha_id = ?').all(id)) { convites.abrir(cv.id, {}, vendedor, false); convites.enviei(cv.id, vendedor); }
  convites.resposta(db.prepare('SELECT id FROM convites WHERE campanha_id = ? LIMIT 1').get(id).id, 'aceitou', vendedor);
  campanhas.editar(id, { valor_contrato: 8000 }, vendedor);
});
after(() => srv.fechar());

test('receita, custo por campanha, listas sem correção, convites e justiça batem com o que aconteceu', () => {
  const r = impacto.resumo({ mes: dataBR().slice(0, 7) });
  assert.deepEqual([r.contratos.fechados, r.contratos.receita_brl], [1, 8000]);
  const gastoCampanha = db.prepare('SELECT sum(usd) AS s FROM gastos_ia WHERE campanha_id = ?').get(id).s;
  assert.ok(gastoCampanha > 0);
  assert.equal(r.custo_ia.por_campanha.find(c => c.id === id).usd, +gastoCampanha.toFixed(4));
  assert.ok(r.custo_ia.por_uso.convite > 0);
  assert.deepEqual([r.listas.aprovadas, r.listas.sem_correcao, r.listas.taxa_sem_correcao], [1, 1, 1]);
  assert.deepEqual([r.convites.enviados, r.convites.aceitos, r.convites.aguardando], [3, 1, 2]);
  const sugeridos = Object.values(r.justica.por_faixa).reduce((a, f) => a + f.sugeridos, 0);
  assert.equal(sugeridos, db.prepare("SELECT count(*) AS n FROM lista_itens WHERE frescor = 'ok'").get().n);
  assert.match(r.observacao, /câmbio/);
});

test('energia só com fator configurado, sempre como estimativa e com a fonte', () => {
  assert.equal(impacto.resumo().energia.wh, null);
  process.env.FATOR_ENERGIA_WH_POR_MTOK = '2';
  process.env.FONTE_FATOR_ENERGIA = 'estudo de teste';
  const e = impacto.resumo().energia;
  assert.ok(e.wh > 0 && e.estimativa === true && e.fonte === 'estudo de teste');
  delete process.env.FATOR_ENERGIA_WH_POR_MTOK;
});

test('rota do impacto e mês inválido', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const r = await c.pedir('GET', '/api/impacto?mes=' + dataBR().slice(0, 7));
  assert.equal(r.status, 200);
  assert.equal(r.dados.contratos.fechados, 1);
  assert.equal((await c.pedir('GET', '/api/impacto?mes=2026-13x')).status, 400);
  assert.equal(impacto.resumo({ mes: '2001-01' }).contratos.fechados, 0);
});
