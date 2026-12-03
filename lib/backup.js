'use strict';
// Backup do banco com VACUUM INTO: uma cópia consistente sem parar o painel.
//
// A origem guardava 7 cópias. Aqui a base pode passar de alguns GB (250 mil
// criadores com posts), e 7 cópias inteiras não cabem no volume: ficam as 3
// mais recentes no volume, e a cópia de fora é a que o admin baixa por
// GET /api/backup. Análise e outras ferramentas leem do backup, nunca do
// banco em produção.

const fs = require('fs');
const path = require('path');
const { db, ARQ } = require('./db');
const { dataBR } = require('./datas');

const MANTER = Number(process.env.BACKUPS_MANTER || 3);
const PASTA = path.join(path.dirname(ARQ), 'backups');

function fazer() {
  fs.mkdirSync(PASTA, { recursive: true });
  const arq = path.join(PASTA, `creator-match-${dataBR()}.db`);
  try { fs.unlinkSync(arq); } catch {}
  try {
    db.exec(`VACUUM INTO '${arq.replace(/'/g, "''")}'`);
  } catch {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    fs.copyFileSync(ARQ, arq);
  }
  const antigos = fs.readdirSync(PASTA).filter(f => /^creator-match-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
  while (antigos.length > MANTER) { try { fs.unlinkSync(path.join(PASTA, antigos.shift())); } catch {} }
  return arq;
}

/** Gera o backup na hora e manda para o navegador. */
function baixar(res) {
  const arq = fazer();
  const tam = fs.statSync(arq).size;
  res.writeHead(200, {
    'content-type': 'application/x-sqlite3',
    'content-length': tam,
    'content-disposition': `attachment; filename="${path.basename(arq)}"`
  });
  fs.createReadStream(arq).pipe(res);
}

module.exports = { fazer, baixar, PASTA };
