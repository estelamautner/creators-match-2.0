CREATE TABLE IF NOT EXISTS bot_campanhas (
  campanha_id INTEGER PRIMARY KEY REFERENCES campanhas(id) ON DELETE CASCADE,
  inicio TEXT NOT NULL, modalidade TEXT NOT NULL, oferta TEXT NOT NULL,
  instagram TEXT NOT NULL, tiktok TEXT NOT NULL, hashtag TEXT NOT NULL,
  proximas TEXT NOT NULL, assinatura TEXT NOT NULL,
  coleta INTEGER NOT NULL, automatico INTEGER NOT NULL, simulado INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bot_perfis (
  id INTEGER PRIMARY KEY, campanha_id INTEGER NOT NULL REFERENCES bot_campanhas(campanha_id) ON DELETE CASCADE,
  rede TEXT NOT NULL, handle TEXT NOT NULL, pessoa TEXT NOT NULL,
  portal_nonce TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  publico INTEGER NOT NULL, seguidores INTEGER, prova TEXT NOT NULL DEFAULT '',
  nichos TEXT NOT NULL DEFAULT '[]', cidade TEXT NOT NULL DEFAULT '', uf TEXT NOT NULL DEFAULT '',
  nota INTEGER NOT NULL DEFAULT 0, motivo TEXT NOT NULL DEFAULT '', origem TEXT NOT NULL, lido_em TEXT NOT NULL,
  permissao TEXT NOT NULL DEFAULT '', conversa TEXT NOT NULL DEFAULT '', entrada_em TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'candidato', enviado_em TEXT, responde_ate TEXT, aceito_em TEXT,
  logistica_em TEXT, pendencia_em TEXT, autorizado_em TEXT, conferir_em TEXT,
  checado_em TEXT, cobertura TEXT NOT NULL DEFAULT '',
  UNIQUE(campanha_id, rede, handle)
);
CREATE INDEX IF NOT EXISTS bot_ranking ON bot_perfis(campanha_id, estado, nota DESC);
CREATE INDEX IF NOT EXISTS bot_pessoa ON bot_perfis(pessoa);
CREATE UNIQUE INDEX IF NOT EXISTS bot_um_convite ON bot_perfis(campanha_id, pessoa) WHERE estado != 'candidato';

CREATE TABLE IF NOT EXISTS bot_bloqueios (chave TEXT PRIMARY KEY);

CREATE TABLE IF NOT EXISTS bot_mensagens (
  id INTEGER PRIMARY KEY, perfil_id INTEGER NOT NULL REFERENCES bot_perfis(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL, situacao TEXT NOT NULL DEFAULT 'pendente', tentativa_em TEXT, enviado_em TEXT,
  recibo TEXT NOT NULL DEFAULT '', detalhe TEXT NOT NULL DEFAULT '', UNIQUE(perfil_id, tipo)
);
CREATE INDEX IF NOT EXISTS bot_fila ON bot_mensagens(situacao, perfil_id);

CREATE TABLE IF NOT EXISTS bot_publicacoes (
  id INTEGER PRIMARY KEY, perfil_id INTEGER NOT NULL REFERENCES bot_perfis(id) ON DELETE CASCADE,
  campanha_id INTEGER NOT NULL REFERENCES bot_campanhas(campanha_id) ON DELETE CASCADE,
  url TEXT NOT NULL, publicado_em TEXT NOT NULL, legenda TEXT NOT NULL,
  curtidas INTEGER, comentarios INTEGER, compartilhamentos INTEGER, salvos INTEGER,
  visualizacoes INTEGER, alcance INTEGER, fonte_alcance TEXT, fonte TEXT NOT NULL, medido_em TEXT NOT NULL,
  UNIQUE(campanha_id, url)
);
CREATE INDEX IF NOT EXISTS bot_posts_perfil ON bot_publicacoes(perfil_id);
CREATE TABLE IF NOT EXISTS bot_cache (
  rede TEXT NOT NULL, handle TEXT NOT NULL, lido_em TEXT NOT NULL, dados TEXT NOT NULL,
  PRIMARY KEY(rede, handle)
);

CREATE TABLE IF NOT EXISTS bot_links_criador (
  perfil_id INTEGER NOT NULL REFERENCES bot_perfis(id) ON DELETE CASCADE,
  url TEXT NOT NULL, alcance INTEGER, informado_em TEXT NOT NULL,
  PRIMARY KEY(perfil_id,url)
);
