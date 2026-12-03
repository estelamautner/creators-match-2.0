'use strict';
// Banco do Creator Match: SQLite nativo do Node, um arquivo, sem servidor e
// sem dependência.
//
// No Railway o disco do container some a cada deploy. Por isso o caminho vem
// de DATA_DIR, apontado para o volume persistente (/data). Localmente cai em
// ./data e funciona igual.
//
// Migração sem ferramenta, como no painel de origem: CREATE TABLE IF NOT
// EXISTS e, para coluna nova, ALTER TABLE ADD COLUMN dentro de try/catch, a
// cada boot. Nunca recriar tabela: a base tem gente de verdade.

const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DIR, { recursive: true });
const ARQ = path.join(DIR, 'creator-match.db');

const db = new DatabaseSync(ARQ);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nome        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  papel       TEXT NOT NULL DEFAULT 'vendedor',
  senha_hash  TEXT NOT NULL,
  ativo       INTEGER NOT NULL DEFAULT 1,
  assinatura  TEXT NOT NULL DEFAULT '',
  criado_em   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS criadores (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  handle                TEXT NOT NULL UNIQUE,
  nome                  TEXT NOT NULL DEFAULT '',
  cidade                TEXT NOT NULL DEFAULT '',
  uf                    TEXT NOT NULL DEFAULT '',
  origem                TEXT NOT NULL DEFAULT '',
  consentimento_em      TEXT NOT NULL DEFAULT '',
  escopo_ia             INTEGER NOT NULL DEFAULT 0,
  escopo_contato        INTEGER NOT NULL DEFAULT 0,
  nao_contatar          INTEGER NOT NULL DEFAULT 0,
  email                 TEXT NOT NULL DEFAULT '',
  whatsapp              TEXT NOT NULL DEFAULT '',
  seguidores            INTEGER NOT NULL DEFAULT 0,
  seguindo              INTEGER NOT NULL DEFAULT 0,
  posts_total           INTEGER NOT NULL DEFAULT 0,
  engajamento_pct       REAL NOT NULL DEFAULT 0,
  posts_30d             INTEGER NOT NULL DEFAULT 0,
  ultima_postagem_em    TEXT NOT NULL DEFAULT '',
  pt_pct                INTEGER NOT NULL DEFAULT 0,
  bio                   TEXT NOT NULL DEFAULT '',
  link_bio              TEXT NOT NULL DEFAULT '',
  saude                 TEXT NOT NULL DEFAULT 'nao_lido',
  leitura_confiavel     INTEGER NOT NULL DEFAULT 0,
  lido_em               TEXT NOT NULL DEFAULT '',
  classificado_em       TEXT NOT NULL DEFAULT '',
  classificacao_status  TEXT NOT NULL DEFAULT '',
  versao_taxonomia      INTEGER NOT NULL DEFAULT 0,
  criado_em             TEXT NOT NULL,
  atualizado_em         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_criadores_seguidores ON criadores(seguidores);
CREATE INDEX IF NOT EXISTS idx_criadores_uf ON criadores(uf);
CREATE INDEX IF NOT EXISTS idx_criadores_saude ON criadores(saude);
CREATE INDEX IF NOT EXISTS idx_criadores_classif ON criadores(classificacao_status, classificado_em);

-- Os últimos 12 posts de cada criador. Imagem nunca é guardada (LGPD,
-- minimização): só o texto que a classificação e o porquê precisam.
CREATE TABLE IF NOT EXISTS posts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  criador_id    INTEGER NOT NULL REFERENCES criadores(id) ON DELETE CASCADE,
  post_id       TEXT NOT NULL,
  publicado_em  TEXT NOT NULL DEFAULT '',
  legenda       TEXT NOT NULL DEFAULT '',
  hashtags      TEXT NOT NULL DEFAULT '',
  mencoes       TEXT NOT NULL DEFAULT '',
  publi         INTEGER NOT NULL DEFAULT 0,
  curtidas      INTEGER NOT NULL DEFAULT 0,
  comentarios   INTEGER NOT NULL DEFAULT 0,
  tipo          TEXT NOT NULL DEFAULT '',
  UNIQUE (criador_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_posts_criador ON posts(criador_id, publicado_em);

-- Um rótulo por nicho por criador. origem: modelo, palavras ou humano. Rótulo
-- humano nunca é sobrescrito pela classificação; humano com confiança 0 quer
-- dizer "não é deste nicho" e tira o criador do nicho de vez.
CREATE TABLE IF NOT EXISTS criador_nichos (
  criador_id        INTEGER NOT NULL REFERENCES criadores(id) ON DELETE CASCADE,
  nicho             TEXT NOT NULL,
  confianca         INTEGER NOT NULL,
  prova             TEXT NOT NULL DEFAULT '[]',
  origem            TEXT NOT NULL,
  versao_taxonomia  INTEGER NOT NULL DEFAULT 0,
  classificado_em   TEXT NOT NULL,
  PRIMARY KEY (criador_id, nicho)
);
CREATE INDEX IF NOT EXISTS idx_nichos ON criador_nichos(nicho, confianca);

CREATE TABLE IF NOT EXISTS campanhas (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  marca                TEXT NOT NULL,
  titulo               TEXT NOT NULL DEFAULT '',
  briefing             TEXT NOT NULL DEFAULT '',
  criterios            TEXT NOT NULL DEFAULT '{}',
  bloco                TEXT NOT NULL DEFAULT '',
  status               TEXT NOT NULL DEFAULT 'rascunho',
  meta                 INTEGER NOT NULL DEFAULT 0,
  resumo_busca         TEXT NOT NULL DEFAULT '{}',
  valor_contrato       REAL NOT NULL DEFAULT 0,
  contrato_fechado_em  TEXT NOT NULL DEFAULT '',
  lista_aprovada_em    TEXT NOT NULL DEFAULT '',
  criado_por           INTEGER,
  criado_em            TEXT NOT NULL,
  atualizado_em        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lista_itens (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  campanha_id     INTEGER NOT NULL REFERENCES campanhas(id) ON DELETE CASCADE,
  criador_id      INTEGER NOT NULL REFERENCES criadores(id),
  rodada          INTEGER NOT NULL DEFAULT 1,
  posicao         INTEGER NOT NULL DEFAULT 0,
  nota            REAL NOT NULL DEFAULT 0,
  componentes     TEXT NOT NULL DEFAULT '{}',
  porque          TEXT NOT NULL DEFAULT '',
  porque_origem   TEXT NOT NULL DEFAULT '',
  citacoes        TEXT NOT NULL DEFAULT '[]',
  frescor         TEXT NOT NULL DEFAULT '',
  frescor_motivo  TEXT NOT NULL DEFAULT '',
  decisao         TEXT NOT NULL DEFAULT 'pendente',
  motivo          TEXT NOT NULL DEFAULT '',
  escalado_para   INTEGER,
  decidido_por    INTEGER,
  decidido_em     TEXT NOT NULL DEFAULT '',
  criado_em       TEXT NOT NULL,
  UNIQUE (campanha_id, criador_id)
);
CREATE INDEX IF NOT EXISTS idx_lista ON lista_itens(campanha_id, decisao);

CREATE TABLE IF NOT EXISTS convites (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  campanha_id    INTEGER NOT NULL REFERENCES campanhas(id) ON DELETE CASCADE,
  criador_id     INTEGER NOT NULL REFERENCES criadores(id),
  canal          TEXT NOT NULL DEFAULT '',
  assunto        TEXT NOT NULL DEFAULT '',
  abertura       TEXT NOT NULL DEFAULT '',
  fechamento     TEXT NOT NULL DEFAULT '',
  texto_editado  TEXT NOT NULL DEFAULT '',
  citacoes       TEXT NOT NULL DEFAULT '[]',
  avisos         TEXT NOT NULL DEFAULT '{}',
  modelo         TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'preparado',
  preparado_por  INTEGER,
  aberto_em      TEXT NOT NULL DEFAULT '',
  enviado_em     TEXT NOT NULL DEFAULT '',
  enviado_por    INTEGER,
  lembrete_em    TEXT NOT NULL DEFAULT '',
  lembrado_em    TEXT NOT NULL DEFAULT '',
  respondido_em  TEXT NOT NULL DEFAULT '',
  criado_em      TEXT NOT NULL,
  UNIQUE (campanha_id, criador_id)
);
CREATE INDEX IF NOT EXISTS idx_convites ON convites(campanha_id, status);

CREATE TABLE IF NOT EXISTS eventos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id  INTEGER,
  tipo        TEXT NOT NULL,
  ref_tipo    TEXT NOT NULL,
  ref_id      INTEGER NOT NULL,
  texto       TEXT NOT NULL DEFAULT '',
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_eventos ON eventos(ref_tipo, ref_id, criado_em);

-- Tudo o que precisa sobreviver a reinício: o container zera a memória a
-- cada deploy (última rotina, gasto com o Claude, trava total).
CREATE TABLE IF NOT EXISTS estado (
  chave          TEXT PRIMARY KEY,
  valor          TEXT NOT NULL,
  atualizado_em  TEXT NOT NULL
);

-- Uma linha por chamada ou lote ao modelo: é o que deixa o painel de impacto
-- mostrar o custo e a energia por mês e por campanha.
CREATE TABLE IF NOT EXISTS gastos_ia (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  em           TEXT NOT NULL,
  uso          TEXT NOT NULL,
  campanha_id  INTEGER,
  modelo       TEXT NOT NULL DEFAULT '',
  entrada      INTEGER NOT NULL DEFAULT 0,
  saida        INTEGER NOT NULL DEFAULT 0,
  leitura      INTEGER NOT NULL DEFAULT 0,
  escrita      INTEGER NOT NULL DEFAULT 0,
  usd          REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_gastos ON gastos_ia(em);

-- Lotes da Batch API. A reserva do pior caso fica gravada: um lote leva horas,
-- e um deploy no meio não pode fazer o teto esquecer dele.
CREATE TABLE IF NOT EXISTS lotes_ia (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  id_lote       TEXT NOT NULL UNIQUE,
  tipo          TEXT NOT NULL,
  itens         INTEGER NOT NULL DEFAULT 0,
  reserva_usd   REAL NOT NULL DEFAULT 0,
  custo_usd     REAL NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'enviado',
  enviado_em    TEXT NOT NULL,
  concluido_em  TEXT NOT NULL DEFAULT '',
  erro          TEXT NOT NULL DEFAULT ''
);
`);

db.exec(fs.readFileSync(path.join(__dirname, 'bot.sql'), 'utf8'));

// Busca de texto em bio e legendas (marca de referência e termos do briefing).
// Sem acento, para "sustentavel" achar "sustentável".
db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS busca_texto USING fts5(
  criador_id UNINDEXED, texto, tokenize = "unicode61 remove_diacritics 2")`);

// Colunas acrescentadas depois da primeira versão: ADD COLUMN em try/catch,
// a cada boot (se já existe, o SQLite recusa e seguimos).
for (const sql of [
  // "Pause invitations" da tela de convites do brief.
  "ALTER TABLE campanhas ADD COLUMN convites_pausados INTEGER NOT NULL DEFAULT 0"
]) { try { db.exec(sql); } catch { /* coluna já existe */ } }

const agora = () => new Date().toISOString();

/** Lê JSON guardado em coluna de texto; nunca lança. */
function lerJson(s, padrao) {
  try { const v = JSON.parse(s || ''); return v ?? padrao; } catch { return padrao; }
}

const estadoLer = c => (db.prepare('SELECT valor FROM estado WHERE chave = ?').get(String(c)) || {}).valor || '';
const estadoGravar = (c, v) => db.prepare(
  `INSERT INTO estado (chave, valor, atualizado_em) VALUES (?, ?, ?)
   ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`
).run(String(c), String(v), agora());

function evento(usuarioId, tipo, refTipo, refId, texto) {
  db.prepare('INSERT INTO eventos (usuario_id, tipo, ref_tipo, ref_id, texto, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
    .run(usuarioId == null ? null : Number(usuarioId), tipo, refTipo, Number(refId), String(texto || ''), agora());
}

function eventosDe(refTipo, refId, limite = 30) {
  return db.prepare(`SELECT e.*, u.nome AS usuario_nome FROM eventos e LEFT JOIN usuarios u ON u.id = e.usuario_id
    WHERE e.ref_tipo = ? AND e.ref_id = ? ORDER BY e.id DESC LIMIT ?`).all(refTipo, Number(refId), Number(limite));
}

/** Roda fn numa transação: ou grava tudo, ou nada. */
function transacao(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

/**
 * Atualiza só as colunas da lista branca. Nada que vem do navegador escreve
 * coluna fora dela (regra herdada da origem).
 */
function atualizar(tabela, id, campos, permitidas, comCarimbo = true) {
  const ks = Object.keys(campos || {}).filter(k => permitidas.includes(k));
  if (!ks.length) return 0;
  const sets = ks.map(k => k + ' = ?').join(', ') + (comCarimbo ? ', atualizado_em = ?' : '');
  const vals = ks.map(k => campos[k]);
  if (comCarimbo) vals.push(agora());
  return db.prepare(`UPDATE ${tabela} SET ${sets} WHERE id = ?`).run(...vals, Number(id)).changes;
}

const contar = tabela => db.prepare(`SELECT count(*) AS n FROM ${tabela}`).get().n;

module.exports = { db, DIR, ARQ, agora, lerJson, estadoLer, estadoGravar, evento, eventosDe, transacao, atualizar, contar };
