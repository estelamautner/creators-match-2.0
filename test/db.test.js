'use strict';
require('./ajuda');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');
const banco = require('../lib/db');
const { dataBR, diasEntre, somarDias } = require('../lib/datas');

test('a migração roda de novo sem erro e sem perder dado', () => {
  banco.estadoGravar('marca', 'antes');
  const caminho = path.join(__dirname, '..', 'lib', 'db.js');
  const saida = execFileSync(process.execPath, ['--no-warnings', '-e',
    `const d = require(${JSON.stringify(caminho)}); process.stdout.write(d.estadoLer('marca'));`], { env: process.env }).toString();
  assert.equal(saida, 'antes');
});

test('atualizar só escreve colunas da lista branca', () => {
  const { db, agora, atualizar } = banco;
  const id = Number(db.prepare('INSERT INTO criadores (handle, criado_em, atualizado_em) VALUES (?, ?, ?)').run('teste.lista', agora(), agora()).lastInsertRowid);
  const n = atualizar('criadores', id, { nome: 'Nome Novo', nao_contatar: 1, coluna_que_nao_existe: 'x' }, ['nome']);
  assert.equal(n, 1);
  const c = db.prepare('SELECT * FROM criadores WHERE id = ?').get(id);
  assert.equal(c.nome, 'Nome Novo');
  assert.equal(c.nao_contatar, 0, 'nao_contatar estava fora da lista e não mudou');
});

test('lerJson nunca lança', () => {
  assert.deepEqual(banco.lerJson('{quebrado', { padrao: 1 }), { padrao: 1 });
  assert.deepEqual(banco.lerJson('', []), []);
});

test('datas de negócio no fuso de Brasília', () => {
  // 01h UTC do dia 2 ainda é dia 1 em Brasília (UTC-3).
  assert.equal(dataBR(new Date('2026-12-02T01:00:00Z')), '2026-12-01');
  assert.equal(dataBR(new Date('2026-12-02T03:30:00Z')), '2026-12-02');
  assert.equal(diasEntre('2026-11-28', '2026-12-02'), 4);
  assert.equal(somarDias('2026-12-30', 3), '2027-01-02');
});
