'use strict';
// "Pause invitations", da tela de convites do brief: pausada, a campanha não
// abre convite, não lembra e não ganha reposição automática; retomada, volta.
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const validacao = require('../lib/validacao');
const convites = require('../lib/convites');
const reposicao = require('../lib/reposicao');

delete process.env.ANTHROPIC_API_KEY;   // convite pelo molde, sem rede

let srv, ana, id;
before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  ana = ajuda.criarUsuario({ papel: 'vendedor', assinatura: 'Ana, da Agência Teste' });
  id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 3 } }, ana);
  await match.rodar(id, { usuarioId: ana.id });
  for (const i of match.lista(id).filter(x => x.frescor === 'ok')) validacao.decidir(i.id, { decisao: 'aprovado' }, ana);
  await convites.prepararTodos(id, ana);
});
after(() => srv.fechar());

test('a lista traz a data da última classificação de cada nome', () => {
  for (const i of match.lista(id)) assert.match(i.classificado_em, /^\d{4}-\d{2}-\d{2}/);
});

test('pausada, a campanha não abre convite, não lembra e sai da reposição; retomada, volta', async () => {
  const c = await ajuda.entrar(srv.base, ana);
  const [a, b] = db.prepare('SELECT id FROM convites WHERE campanha_id = ? ORDER BY id').all(id);
  convites.abrir(b.id, {}, ana, false);
  convites.enviei(b.id, ana);
  db.prepare("UPDATE convites SET status = 'recusou' WHERE id = ?").run(b.id);   // vaga aberta para a reposição

  assert.equal((await c.pedir('PATCH', '/api/campanha?id=' + id, { convites_pausados: true })).status, 200);
  assert.equal((await c.pedir('POST', '/api/convite/abrir', { id: a.id })).status, 409);
  assert.equal(convites.listar(id, ana).progresso.pausado, true);
  assert.ok(!reposicao.candidatas().includes(id));

  assert.equal((await c.pedir('PATCH', '/api/campanha?id=' + id, { convites_pausados: false })).status, 200);
  assert.equal((await c.pedir('POST', '/api/convite/abrir', { id: a.id })).dados.ok, true);
  assert.ok(reposicao.candidatas().includes(id));
});
