'use strict';
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const simulador = require('./simulador');
const { db, agora } = require('../lib/db');
const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');
const match = require('../lib/match');
const validacao = require('../lib/validacao');
const convites = require('../lib/convites');
const criadores = require('../lib/criadores');
const travas = require('../lib/travas');
const reposicao = require('../lib/reposicao');
const { dataBR, somarDias } = require('../lib/datas');

const sim = simulador.instalar();
let srv, vendedor, id, real;
const BLOCO = semente.CAMPANHA_EXEMPLO.bloco;

before(async () => {
  semente.popular();
  srv = await ajuda.subirServidor();
  vendedor = ajuda.criarUsuario({ papel: 'vendedor', assinatura: 'Ana Paula, da Agência Exemplo' });
  id = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 4 } }, vendedor);
  await match.rodar(id, { usuarioId: vendedor.id });
  for (const i of match.lista(id).filter(x => x.frescor === 'ok')) validacao.decidir(i.id, { decisao: 'aprovado' }, vendedor);
  // Um criador com dado de formato real, para conferir os links (a semente nunca abre aplicativo).
  criadores.importar([{ handle: 'teste.real', nome: 'Teste Real', whatsapp: '(11) 98888-7777', email: 'teste.real@exemplo.test', escopo_ia: 'sim', escopo_contato: 'sim' }]);
  const hoje = dataBR();
  criadores.importarPosts([1, 2, 3, 4].map(n => ({ handle: 'teste.real', post_id: 'r' + n, publicado_em: somarDias(hoje, -n), legenda: 'Garimpo no brechó com slow fashion de verdade, dia ' + n })));
  real = db.prepare("SELECT * FROM criadores WHERE handle = 'teste.real'").get();
  require('../lib/classificador').rotuloHumano(real.id, 'moda_sustentavel', true, vendedor.id);
  db.prepare("INSERT INTO lista_itens (campanha_id, criador_id, rodada, decisao, porque, criado_em) VALUES (?, ?, 9, 'aprovado', 'teste', ?)").run(id, real.id, agora());
});
after(() => srv.fechar());

const conviteDe = criadorId => db.prepare('SELECT * FROM convites WHERE campanha_id = ? AND criador_id = ?').get(id, criadorId);

test('preparar todos: bloco inteiro pelo código, saída e assinatura, sem travessão, travas limpas', async () => {
  const c = await ajuda.entrar(srv.base, vendedor);
  const aprovados = (await c.pedir('GET', '/api/campanha/convites?id=' + id)).dados.aprovados;
  const ranking = match.lista(id).find(item => item.decisao === 'aprovado' && item.nota > 0);
  assert.ok(aprovados.some(pessoa => pessoa.nota === ranking.nota && pessoa.porque === ranking.porque));
  assert.equal((await c.pedir('POST', '/api/campanha/preparar-convites', { id })).status, 200);
  const fim = await require('../lib/rodada').esperar('convites:' + id);
  assert.equal(fim.resultado.preparados, 5);
  const convitesPreparados = (await c.pedir('GET', '/api/campanha/convites?id=' + id)).dados;
  assert.deepEqual(convitesPreparados.aprovados, []);
  const conviteComNota = convitesPreparados.itens.find(item => item.criador_id === ranking.criador_id);
  assert.equal(conviteComNota.nota, ranking.nota);
  assert.equal(conviteComNota.porque, ranking.porque);
  for (const cv of db.prepare('SELECT * FROM convites WHERE campanha_id = ?').all(id)) {
    const v = convites.ver(cv.id, vendedor);
    assert.ok(v.texto.includes(BLOCO), 'bloco inteiro');
    assert.ok(v.texto.includes(travas.FRASE_SAIDA));
    assert.ok(v.texto.endsWith('Ana Paula, da Agência Exemplo'));
    assert.ok(!/[\u2014\u2013]/.test(v.texto));
    assert.deepEqual(v.bloqueios, [], JSON.stringify(v.bloqueios));
  }
  // O modelo viu o bloco só para saber o que ele diz, e a revisão rodou.
  const pedido = sim.chamadas.find(p => /TAREFA: convite/.test(p.system[0].text) && !/revisor/.test(p.system[0].text));
  assert.match(pedido.system[0].text, /não copie, não resuma, não repita/);
  assert.equal(pedido.model, 'claude-opus-5-5');
  assert.ok(!pedido.messages[0].content.includes(real.whatsapp), 'telefone nunca vai para o modelo');
});

test('copiar e abrir: criador fictício nunca abre aplicativo', () => {
  const seed = db.prepare("SELECT cv.id FROM convites cv JOIN criadores c ON c.id = cv.criador_id WHERE cv.campanha_id = ? AND c.origem = 'semente' LIMIT 1").get(id);
  const r = convites.abrir(seed.id, {}, vendedor, false);
  assert.equal(r.ok, true);
  assert.equal(r.link, null);
  assert.match(r.aviso_ficticio, /fictício/);
});

test('links por canal e aparelho', () => {
  const cv = conviteDe(real.id);
  const pc = convites.abrir(cv.id, { canal: 'whatsapp' }, vendedor, false);
  assert.match(pc.link, /^https:\/\/web\.whatsapp\.com\/send\?phone=5511988887777&text=/);
  assert.ok(decodeURIComponent(pc.link).includes(BLOCO));
  assert.match(convites.abrir(cv.id, {}, vendedor, true).link, /^https:\/\/wa\.me\/5511988887777\?text=/);
  assert.match(convites.abrir(cv.id, { canal: 'email' }, vendedor, false).link, /^https:\/\/mail\.google\.com\/mail\/\?view=cm&fs=1&to=teste\.real%40exemplo\.test&su=/);
  assert.match(convites.abrir(cv.id, {}, vendedor, true).link, /^mailto:teste\.real@exemplo\.test\?subject=/);
  const ig = convites.abrir(cv.id, { canal: 'instagram' }, vendedor, false);
  assert.equal(ig.link, 'https://ig.me/m/teste.real');
  assert.deepEqual(ig.partes, [ig.texto]);
});

test('Direct acima de 1.000 caracteres vai em partes, cortadas entre parágrafos', () => {
  const longo = Array.from({ length: 6 }, (_, i) => `Parágrafo ${i} ` + 'palavra '.repeat(30)).join('\n\n');
  const p = travas.partes(longo);
  assert.ok(p.length >= 2 && p.every(x => x.length <= 950));
  assert.equal(p.join('\n\n'), travas.normal(longo));
});

test('as travas pegam o que o modelo não podia escrever', async () => {
  for (const [modo, rx] of [['numero_fora', /número, valor ou prazo fora do bloco/], ['concorrente', /Fast Moda Já/], ['escolhido', /já escolheu/], ['citacao_falsa', /post que não está entre os guardados/]]) {
    simulador.zerar();
    sim.modos.add(modo);
    await convites.preparar(id, real.id, vendedor);
    const v = convites.ver(conviteDe(real.id).id, vendedor);
    assert.ok(v.bloqueios.some(b => rx.test(b)), modo + ': ' + JSON.stringify(v.bloqueios));
    const r = convites.abrir(conviteDe(real.id).id, {}, vendedor, false);
    assert.equal(r.ok, false, 'com bloqueio, não abre');
    assert.equal(r.link, undefined);
  }
  simulador.zerar();
  sim.modos.add('travessao');
  await convites.preparar(id, real.id, vendedor);
  assert.ok(!/[\u2014\u2013]/.test(conviteDe(real.id).abertura), 'o código troca travessão por vírgula');
  simulador.zerar();
  await convites.preparar(id, real.id, vendedor);
});

test('texto editado: bloco mexido e número fora viram aviso; assinatura e saída continuam obrigatórias', () => {
  const cv = conviteDe(real.id);
  const base = convites.ver(cv.id, vendedor).texto;
  let v = convites.salvar(cv.id, { texto: base.replace(BLOCO, 'Cachê de R$ 900, falamos dos detalhes.') }, vendedor);
  assert.equal(v.editado, true);
  assert.deepEqual(v.bloqueios, []);
  assert.ok(v.avisos.some(a => /bloco/.test(a)) && v.avisos.some(a => /fora do bloco/.test(a)));
  v = convites.salvar(cv.id, { texto: base.replace('Ana Paula, da Agência Exemplo', '') }, vendedor);
  assert.ok(v.bloqueios.some(b => /assinatura/.test(b)));
  v = convites.salvar(cv.id, { texto: base.replace(travas.FRASE_SAIDA, '') }, vendedor);
  assert.ok(v.bloqueios.some(b => /frase de saída/.test(b)));
  v = convites.salvar(cv.id, { texto: base }, vendedor);
  assert.equal(v.editado, false, 'texto igual ao composto não conta como edição');
});

test('enviei só depois de abrir; lembrete vence no meio do prazo', async () => {
  const cv = conviteDe(real.id);
  db.prepare("UPDATE convites SET status = 'preparado' WHERE id = ?").run(cv.id);
  const c = await ajuda.entrar(srv.base, vendedor);
  assert.equal((await c.pedir('POST', '/api/convite/enviei', { id: cv.id })).status, 409);
  assert.equal((await c.pedir('POST', '/api/convite/abrir', { id: cv.id })).dados.ok, true);
  assert.equal((await c.pedir('POST', '/api/convite/enviei', { id: cv.id })).status, 200);
  const depois = conviteDe(real.id);
  assert.equal(depois.status, 'enviado');
  assert.equal(depois.lembrete_em, somarDias(dataBR(), 2));
  const l = convites.lembrete(cv.id, vendedor, false);
  assert.equal(l.ok, true, JSON.stringify(l.bloqueios));
  assert.match(l.link, /web\.whatsapp\.com|mail\.google|ig\.me/);
});

test('"sair" vira não contatar, para sempre e em todo caminho', () => {
  const cv = conviteDe(real.id);
  convites.resposta(cv.id, 'sair', vendedor);
  assert.equal(db.prepare('SELECT nao_contatar FROM criadores WHERE id = ?').get(real.id).nao_contatar, 1);
  assert.throws(() => convites.lembrete(cv.id, vendedor, false), /Só convite enviado|não ser contatada/);
  assert.throws(() => convites.abrir(cv.id, {}, vendedor, false), /não ser contatada/);
  assert.ok(!match.buscarCandidatos(campanhas.ler(campanhas.criar(semente.CAMPANHA_EXEMPLO, vendedor))).some(x => x.id === real.id));
});

test('prazo vencido vira "sem resposta"; o agente de reposição propõe nomes e espera aprovação', async () => {
  const seeds = db.prepare("SELECT cv.id FROM convites cv JOIN criadores c ON c.id = cv.criador_id WHERE cv.campanha_id = ? AND c.origem = 'semente'").all(id);
  for (const s of seeds) { db.prepare("UPDATE convites SET status = 'aberto' WHERE id = ?").run(s.id); convites.enviei(s.id, vendedor); }
  convites.resposta(seeds[0].id, 'aceitou', vendedor);
  db.prepare('UPDATE convites SET enviado_em = ? WHERE id = ?').run(new Date(Date.now() - 6 * 864e5).toISOString(), seeds[1].id);
  assert.equal(convites.cadencia().sem_resposta, 1);
  const vagas = validacao.vagasAbertas(id);
  assert.ok(vagas >= 1, 'vagas: ' + vagas);
  const antes = db.prepare("SELECT count(*) AS n FROM convites WHERE campanha_id = ?").get(id).n;
  const r = await reposicao.rodar();
  assert.equal(r.campanhas.length, 1);
  assert.ok(r.campanhas[0].servem >= 1);
  assert.ok(db.prepare("SELECT count(*) AS n FROM lista_itens WHERE campanha_id = ? AND decisao = 'pendente'").get(id).n >= 1, 'nomes novos esperando aprovação');
  assert.equal(db.prepare("SELECT count(*) AS n FROM convites WHERE campanha_id = ?").get(id).n, antes, 'nenhum convite novo sem aprovação');
  assert.deepEqual((await reposicao.rodar()).campanhas, [], 'uma vez por dia');
});

test('revisão cortada é descartada e fica o rascunho', async () => {
  const outro = db.prepare("SELECT criador_id FROM lista_itens WHERE campanha_id = ? AND decisao = 'pendente' LIMIT 1").get(id);
  const item = db.prepare('SELECT id FROM lista_itens WHERE campanha_id = ? AND criador_id = ?').get(id, outro.criador_id);
  validacao.decidir(item.id, { decisao: 'aprovado' }, vendedor);
  sim.modos.add('revisao_curta');
  const cv = await convites.preparar(id, outro.criador_id, vendedor);
  assert.match(JSON.parse(cv.avisos).revisao_descartada, /cortada/);
  assert.ok(cv.abertura.length > 40);
  simulador.zerar();
});

test('sem modelo, o molde cita um post real e passa nas travas', async () => {
  const chave = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  const outra = campanhas.criar({ ...semente.CAMPANHA_EXEMPLO, titulo: 'Sem modelo', criterios: { ...semente.CAMPANHA_EXEMPLO.criterios, quantidade: 1 } }, vendedor);
  await match.rodar(outra, { usuarioId: vendedor.id });
  const item = match.lista(outra).find(i => i.frescor === 'ok');
  validacao.decidir(item.id, { decisao: 'aprovado' }, vendedor);
  const cv = await convites.preparar(outra, item.criador_id, vendedor);
  const v = convites.ver(cv.id, vendedor);
  assert.equal(v.origem, 'molde');
  assert.deepEqual(v.bloqueios, [], JSON.stringify(v.bloqueios));
  assert.equal(v.convite.citacoes.length, 1);
  process.env.ANTHROPIC_API_KEY = chave;
});
