'use strict';
// Regressões da auditoria de 27/11/2026: cada teste prende um furo que foi
// achado e corrigido, para ele não voltar.
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const validacao = require('../lib/validacao');
const convites = require('../lib/convites');
const criadores = require('../lib/criadores');
const travas = require('../lib/travas');

// Sem chave: o porquê e o convite saem pelo código, sem rede nenhuma.
delete process.env.ANTHROPIC_API_KEY;

let srv, admin, ana, bia, id;

before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  admin = ajuda.criarUsuario({ papel: 'admin' });
  ana = ajuda.criarUsuario({ papel: 'vendedor', assinatura: 'Ana, da Agência Teste' });
  bia = ajuda.criarUsuario({ papel: 'vendedor', assinatura: 'Bia, da Agência Teste' });
  id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 3 } }, ana);
  await match.rodar(id, { usuarioId: ana.id });
  for (const i of match.lista(id).filter(x => x.frescor === 'ok')) validacao.decidir(i.id, { decisao: 'aprovado' }, ana);
  await convites.prepararTodos(id, ana);
});
after(() => srv.fechar());

const convitesDaCampanha = () => db.prepare('SELECT * FROM convites WHERE campanha_id = ? ORDER BY id').all(id);

test('texto entre aspas não escapa das travas; só a citação real de legenda perdoa número', () => {
  const bloco = 'Campanha X:\n· Cachê: R$ 800.';
  const texto = meio => ['Oi, Ana, tudo bem? ' + meio, bloco, 'Faz sentido?', travas.FRASE_SAIDA, 'Vera, Agência'].join('\n\n');
  const ctx = { bloco, assinatura: 'Vera, Agência', concorrentes: ['Fast Moda Já'], citacoes: [], postIds: [],
    legendas: ['Desafio de 30 dias de looks com peças de brechó, vem comigo'] };
  assert.ok(travas.conferir(texto('Vi o seu post "parceria com a Fast Moda Já".'), ctx).bloqueios.some(b => /concorrente/.test(b)));
  assert.ok(travas.conferir(texto('"Você foi escolhida" pela marca.'), ctx).bloqueios.some(b => /escolheu/.test(b)));
  assert.ok(travas.conferir(texto('Você ganha "R$ 2.000".'), ctx).bloqueios.some(b => /fora do bloco/.test(b)));
  assert.deepEqual(travas.conferir(texto('Vi o seu post "Desafio de 30 dias de looks com peças de brechó, vem…" e amei.'), ctx).bloqueios, []);
});

test('convite de nome que deixou de ser aprovado não abre', () => {
  const cv = convitesDaCampanha()[0];
  const item = db.prepare('SELECT id FROM lista_itens WHERE campanha_id = ? AND criador_id = ?').get(id, cv.criador_id);
  validacao.decidir(item.id, { decisao: 'descartado' }, ana);
  assert.throws(() => convites.abrir(cv.id, {}, ana, false), /não está mais aprovado/);
  validacao.decidir(item.id, { decisao: 'aprovado' }, ana);
  assert.equal(convites.abrir(cv.id, {}, ana, false).ok, true);
});

test('convite de quem perdeu o consentimento de contato não abre', () => {
  const cv = convitesDaCampanha()[1];
  const c = db.prepare('SELECT handle FROM criadores WHERE id = ?').get(cv.criador_id);
  criadores.importar([{ handle: c.handle, escopo_contato: 'não' }]);
  assert.throws(() => convites.abrir(cv.id, {}, ana, false), /consentimento/);
});

test('importação que liga "não contatar" encerra o convite ainda não enviado', () => {
  const cv = convitesDaCampanha()[2];
  const c = db.prepare('SELECT handle FROM criadores WHERE id = ?').get(cv.criador_id);
  criadores.importar([{ handle: c.handle, nao_contatar: 'sim' }]);
  assert.equal(db.prepare('SELECT status FROM convites WHERE id = ?').get(cv.id).status, 'encerrado');
});

test('vendedora não lê convite de campanha de outra pessoa', async () => {
  const c = await ajuda.entrar(srv.base, bia);
  const cv = convitesDaCampanha()[0];
  assert.equal((await c.pedir('GET', '/api/convite?id=' + cv.id)).status, 403);
  const dona = await ajuda.entrar(srv.base, ana);
  assert.equal((await dona.pedir('GET', '/api/convite?id=' + cv.id)).status, 200);
});

test('busca só com aspas responde vazio, sem erro 500', async () => {
  const c = await ajuda.entrar(srv.base, admin);
  const r = await c.pedir('GET', '/api/criadores?q=' + encodeURIComponent('"'));
  assert.equal(r.status, 200);
  assert.equal(r.dados.total, 0);
});

test('admin não muda o próprio papel (o sistema não pode ficar sem admin)', async () => {
  const c = await ajuda.entrar(srv.base, admin);
  const r = await c.pedir('PATCH', '/api/usuarios?id=' + admin.id, { papel: 'vendedor' });
  assert.equal(r.status, 400);
  assert.equal(db.prepare('SELECT papel FROM usuarios WHERE id = ?').get(admin.id).papel, 'admin');
});
