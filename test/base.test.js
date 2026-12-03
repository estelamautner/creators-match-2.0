'use strict';
const ajuda = require('./ajuda');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const criadores = require('../lib/criadores');
const csv = require('../lib/csv');
const xlsx = require('../lib/xlsx');
const { lerLinhas } = require('../lib/xlsx-ler');
const { dataBR, somarDias } = require('../lib/datas');

const pegar = h => db.prepare('SELECT * FROM criadores WHERE handle = ?').get(h);

let srv, gestor, vendedor;
before(async () => {
  srv = await ajuda.subirServidor();
  gestor = ajuda.criarUsuario({ papel: 'gestor' });
  vendedor = ajuda.criarUsuario({ papel: 'vendedor' });
});
after(() => srv.fechar());

test('importa, normaliza o @ e ignora linha sem @ válido', () => {
  const r = criadores.importar(csv.parse([
    'Instagram;Nome;UF;Seguidores;WhatsApp;E-mail;optin_ia;optin_contato',
    '@Ana.Teste;Ana Teste;sp;12.345;(11) 98765-4321;ANA@exemplo.test;sim;sim',
    'https://instagram.com/bruno_teste/;Bruno;RJ;8,5 mil;wa.me/message/ABC123;bruno@exemplo.test;1;0',
    ';Sem Arroba;SP;100;;;1;1',
    'inválido!!;Inválido;SP;100;;;1;1'
  ].join('\n')));
  assert.deepEqual([r.novos, r.atualizados, r.total_ignorados], [2, 0, 2]);
  const ana = pegar('ana.teste');
  assert.equal(ana.uf, 'SP');
  assert.equal(ana.seguidores, 12345);
  assert.equal(ana.whatsapp, '5511987654321');
  assert.equal(ana.email, 'ana@exemplo.test');
  assert.deepEqual([ana.escopo_ia, ana.escopo_contato], [1, 1]);
  const bruno = pegar('bruno_teste');
  assert.equal(bruno.seguidores, 8500);
  assert.equal(bruno.whatsapp, '', 'link wa.me/message não vira telefone');
  assert.equal(bruno.escopo_contato, 0);
});

test('linha sem consentimento entra com escopo zero', () => {
  criadores.importar(csv.parse('handle,nome\nsem.consentimento,Fulana'));
  const c = pegar('sem.consentimento');
  assert.deepEqual([c.escopo_ia, c.escopo_contato], [0, 0]);
});

test('reimportar não duplica, não apaga e "não contatar" nunca desliga', () => {
  criadores.importar(csv.parse('handle,nao_contatar\nana.teste,sim'));
  const r = criadores.importar(csv.parse('handle,nome,seguidores,nao_contatar\nana.teste,,13000,nao'));
  assert.equal(r.novos, 0);
  const ana = pegar('ana.teste');
  assert.equal(ana.nome, 'Ana Teste', 'campo vazio no arquivo não apaga');
  assert.equal(ana.seguidores, 13000, 'campo preenchido atualiza');
  assert.equal(ana.nao_contatar, 1, 'quem pediu para sair não volta');
  assert.equal(db.prepare("SELECT count(*) AS n FROM criadores WHERE handle = 'ana.teste'").get().n, 1);
});

test('posts: guarda só os 12 últimos, calcula saúde e alimenta a busca sem acento', () => {
  const hoje = dataBR();
  const linhas = ['handle,post_id,publicado_em,legenda,curtidas,comentarios'];
  for (let i = 1; i <= 14; i++) linhas.push(`ana.teste,p${i},${somarDias(hoje, -i * 3)},"Look de brechó sustentável para você, dia ${i}",500,20`);
  linhas.push(`bruno_teste,b1,${somarDias(hoje, -90)},"Treino de hoje com a gente na academia",100,5`);
  const r = criadores.importarPosts(csv.parse(linhas.join('\n')));
  assert.equal(r.criadores, 2);
  const ana = pegar('ana.teste');
  assert.equal(db.prepare('SELECT count(*) AS n FROM posts WHERE criador_id = ?').get(ana.id).n, 12);
  assert.equal(ana.saude, 'ativo');
  assert.equal(ana.posts_30d, 10);
  assert.ok(ana.pt_pct >= 80, 'legendas em português');
  assert.equal(pegar('bruno_teste').saude, 'parado');
  const achou = criadores.buscar({ q: 'sustentavel' });
  assert.ok(achou.criadores.some(c => c.handle === 'ana.teste'));
});

test('busca paginada por SQL, com filtro de nicho', () => {
  const ana = pegar('ana.teste');
  db.prepare("INSERT INTO criador_nichos (criador_id, nicho, confianca, prova, origem, classificado_em) VALUES (?, 'moda_sustentavel', 80, '[]', 'humano', ?)").run(ana.id, new Date().toISOString());
  const r = criadores.buscar({ nicho: 'moda_sustentavel', por_pagina: 1 });
  assert.equal(r.total, 1);
  assert.equal(r.criadores[0].handle, 'ana.teste');
  assert.equal(r.criadores[0].nichos[0].nome, 'Moda sustentável');
  assert.equal(criadores.buscar({ q: '"); DROP TABLE criadores; --' }).total, 0, 'texto livre nunca vira comando');
});

test('lê o .xlsx com título em cima do cabeçalho', () => {
  const buf = xlsx.gerar([{ nome: 'Base', titulo: 'Base de criadores', subtitulo: 'exportada', colunas: [{ titulo: 'Handle' }, { titulo: 'Nome' }, { titulo: 'Seguidores' }],
    linhas: [['@carla.xlsx', 'Carla & Cia', 5400], ['dani.xlsx', 'Dani <teste>', 23000]] }]);
  const brutas = lerLinhas(buf);
  const objs = csv.paraObjetos(brutas, criadores.linhaDeCabecalho(brutas));
  assert.equal(objs.length, 2);
  assert.equal(objs[0].Nome, 'Carla & Cia');
  assert.equal(objs[1].Seguidores, '23000');
});

test('rotas: gestor importa CSV e XLSX; vendedor não importa', async () => {
  const v = await ajuda.entrar(srv.base, vendedor);
  assert.equal((await v.pedir('POST', '/api/criadores/importar', { formato: 'csv', conteudo: 'handle\nx.y' })).status, 403);
  const g = await ajuda.entrar(srv.base, gestor);
  const r1 = await g.pedir('POST', '/api/criadores/importar', { formato: 'csv', conteudo: 'handle,nome,optin_ia,optin_contato\nrota.csv,Rota CSV,1,1' });
  assert.equal(r1.status, 200);
  assert.equal(r1.dados.novos, 1);
  const buf = xlsx.gerar([{ nome: 'B', titulo: 'B', colunas: [{ titulo: 'instagram' }, { titulo: 'nome' }], linhas: [['rota.xlsx', 'Rota XLSX']] }]);
  const r2 = await g.pedir('POST', '/api/criadores/importar', { formato: 'xlsx', conteudo: buf.toString('base64') });
  assert.equal(r2.status, 200);
  assert.equal(r2.dados.novos, 1);
  const lista = await v.pedir('GET', '/api/criadores?q=rota');
  assert.equal(lista.status, 200);
  assert.equal(lista.dados.total, 2);
  const ficha = await v.pedir('GET', '/api/criador?id=' + pegar('ana.teste').id);
  assert.equal(ficha.dados.posts.length, 12);
});

test('não contatar encerra convite que ainda não saiu', async () => {
  const v = await ajuda.entrar(srv.base, vendedor);
  const id = pegar('rota.csv').id;
  const r = await v.pedir('POST', '/api/criador/nao-contatar', { id, motivo: 'pediu por mensagem' });
  assert.equal(r.status, 200);
  assert.equal(pegar('rota.csv').nao_contatar, 1);
});
