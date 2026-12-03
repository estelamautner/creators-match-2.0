'use strict';
// A base de criadores: importação, leitura dos posts, busca e ficha.
//
// A base do cliente tem cerca de 250 mil criadores com opt-in. Regras da
// importação, herdadas da origem:
//   - a chave natural é o @ normalizado: reimportar não duplica;
//   - campo vazio no arquivo nunca apaga campo preenchido;
//   - sem escopo de consentimento na linha, o criador entra mas não é lido,
//     classificado nem convidado;
//   - "não contatar" só liga pela importação, nunca desliga: quem pediu para
//     sair não volta porque uma planilha antiga foi reimportada.
//
// Lista e contagens sempre por SQL e paginadas. A origem carregava a tabela
// inteira na memória a cada tela, o que com 250 mil linhas não cabe.

const { db, agora, transacao, evento, eventosDe, lerJson, atualizar } = require('./db');
const { normalizarBR } = require('./telefone');
const { fracaoPortugues } = require('./idioma');
const { dataBR, diasEntre } = require('./datas');
const { erro } = require('./http');
const taxonomia = require('./taxonomia');

const MAX_POSTS = 12;
const DIAS_PARADO = 60;
const UFS = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');

function normalizarHandle(bruto) {
  let h = String(bruto || '').trim();
  const link = /instagram\.com\/([A-Za-z0-9._]{1,30})/i.exec(h);
  if (link) h = link[1];
  h = h.replace(/^@/, '').replace(/\/+$/, '').toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(h) && !/^\.|\.$|\.\./.test(h) ? h : '';
}

// Cabeçalhos aceitos na planilha do cliente (minúsculo, sem acento, _ no lugar de espaço).
const ALIAS = {
  handle: ['handle', 'instagram', 'perfil', '@', 'usuario', 'arroba', 'user'],
  nome: ['nome', 'name', 'nome_completo'],
  cidade: ['cidade', 'city', 'municipio'],
  uf: ['uf', 'estado', 'state'],
  seguidores: ['seguidores', 'followers'],
  seguindo: ['seguindo', 'following'],
  posts_total: ['posts_total', 'publicacoes', 'total_posts'],
  engajamento_pct: ['engajamento', 'engajamento_pct', 'engagement', 'taxa_engajamento'],
  email: ['email', 'e-mail', 'e_mail'],
  whatsapp: ['whatsapp', 'telefone', 'celular', 'fone', 'phone'],
  consentimento_em: ['consentimento_em', 'data_optin', 'optin_em', 'data_consentimento', 'opt_in_em'],
  escopo_ia: ['escopo_ia', 'optin_ia', 'consente_ia'],
  escopo_contato: ['escopo_contato', 'optin_contato', 'consente_contato'],
  nao_contatar: ['nao_contatar', 'opt_out', 'descadastrado'],
  bio: ['bio', 'biografia'],
  link_bio: ['link_bio', 'link', 'site']
};
const ALIAS_POSTS = {
  handle: ALIAS.handle,
  post_id: ['post_id', 'id_post', 'id'],
  publicado_em: ['publicado_em', 'data', 'data_post', 'timestamp'],
  legenda: ['legenda', 'caption', 'texto'],
  hashtags: ['hashtags'],
  mencoes: ['mencoes', 'mentions', 'marcacoes'],
  publi: ['publi', 'parceria_paga', 'patrocinado'],
  curtidas: ['curtidas', 'likes'],
  comentarios: ['comentarios', 'comments'],
  tipo: ['tipo', 'formato']
};

const chaveCab = h => semAcento(h).toLowerCase().trim().replace(/\s+/g, '_');

function mapear(cabecalhos, alias) {
  const mapa = {};
  for (const h of cabecalhos) {
    const k = chaveCab(h);
    for (const [canon, nomes] of Object.entries(alias)) if (!mapa[canon] && nomes.includes(k)) mapa[canon] = h;
  }
  return mapa;
}

/** Acha a linha de cabeçalho numa planilha que pode ter título em cima. */
function linhaDeCabecalho(linhas, alias = ALIAS) {
  for (let i = 0; i < Math.min(10, linhas.length); i++) {
    if (linhas[i].some(c => alias.handle.includes(chaveCab(c)))) return i;
  }
  return 0;
}

function numero(v) {
  let s = String(v ?? '').trim().toLowerCase().replace(/\s/g, '');
  if (!s) return null;
  let mult = 1;
  if (/(k|mil)$/.test(s)) { mult = 1e3; s = s.replace(/(k|mil)$/, ''); }
  else if (/(m|mi)$/.test(s)) { mult = 1e6; s = s.replace(/(m|mi)$/, ''); }
  if (mult > 1) s = s.replace(',', '.');
  else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  const n = Number(s.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * mult) : null;
}

function percentual(v) {
  const s = String(v ?? '').trim().replace('%', '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function simNao(v) {
  const s = semAcento(v).toLowerCase().trim();
  if (['1', 'sim', 's', 'true', 'x', 'yes', 'y', 'verdadeiro'].includes(s)) return 1;
  if (['0', 'nao', 'n', 'false', 'no', 'falso'].includes(s)) return 0;
  return null;
}

function data(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 864e5).toISOString().slice(0, 10);
  return '';
}

function extrair(linha, mapa) {
  const v = k => (mapa[k] ? linha[mapa[k]] : undefined);
  const d = { handle: normalizarHandle(v('handle')) };
  const texto = k => { const x = String(v(k) ?? '').trim(); if (x) d[k] = x; };
  texto('nome'); texto('cidade'); texto('bio'); texto('link_bio');
  const uf = String(v('uf') ?? '').trim().toUpperCase();
  if (UFS.has(uf)) d.uf = uf;
  for (const k of ['seguidores', 'seguindo', 'posts_total']) { const n = numero(v(k)); if (n !== null) d[k] = n; }
  const eng = percentual(v('engajamento_pct'));
  if (eng !== null) d.engajamento_pct = eng;
  const email = String(v('email') ?? '').trim().toLowerCase();
  if (EMAIL.test(email)) d.email = email;
  const tel = normalizarBR(v('whatsapp'));
  if (tel) d.whatsapp = tel;
  const cons = data(v('consentimento_em'));
  if (cons) d.consentimento_em = cons;
  for (const k of ['escopo_ia', 'escopo_contato', 'nao_contatar']) { const b = simNao(v(k)); if (b !== null) d[k] = b; }
  return d;
}

const COLUNAS_IMPORT = ['nome', 'cidade', 'uf', 'bio', 'link_bio', 'seguidores', 'seguindo', 'posts_total', 'engajamento_pct',
  'email', 'whatsapp', 'consentimento_em', 'escopo_ia', 'escopo_contato', 'nao_contatar'];

function inserirCriador(d, origem) {
  const cols = ['handle', 'origem', 'criado_em', 'atualizado_em', ...COLUNAS_IMPORT.filter(k => d[k] !== undefined)];
  const ts = agora();
  const vals = cols.map(k => (k === 'origem' ? origem : k === 'criado_em' || k === 'atualizado_em' ? ts : d[k]));
  return Number(db.prepare(`INSERT INTO criadores (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...vals).lastInsertRowid);
}

/** Importa criadores. `linhas` são objetos com os cabeçalhos da planilha. */
function importar(linhas, { origem = 'importacao', usuarioId = null } = {}) {
  if (!linhas.length) throw erro(400, 'A planilha está vazia.');
  const mapa = mapear(Object.keys(linhas[0]), ALIAS);
  if (!mapa.handle) throw erro(400, 'A planilha não tem coluna de @ (handle, instagram ou perfil).');
  let novos = 0, atualizados = 0;
  const ignorados = [];
  transacao(() => {
    linhas.forEach((l, i) => {
      const d = extrair(l, mapa);
      if (!d.handle) { ignorados.push({ linha: i + 2, motivo: '@ vazio ou inválido' }); return; }
      if (db.prepare('SELECT 1 FROM bot_bloqueios WHERE chave=?').get('instagram:' + d.handle)) d.nao_contatar = 1;
      const atual = db.prepare('SELECT * FROM criadores WHERE handle = ?').get(d.handle);
      if (!atual) { inserirCriador(d, origem); novos++; return; }
      const campos = {};
      for (const k of COLUNAS_IMPORT) {
        if (d[k] === undefined || String(d[k]) === String(atual[k])) continue;
        if (k === 'nao_contatar' && atual.nao_contatar === 1 && d[k] === 0) continue;   // sair é para sempre
        campos[k] = d[k];
      }
      if (Object.keys(campos).length) {
        atualizar('criadores', atual.id, campos, COLUNAS_IMPORT);
        if (campos.nao_contatar) {
          db.prepare("UPDATE convites SET status = 'encerrado' WHERE criador_id = ? AND status IN ('preparado', 'aberto')").run(atual.id);
          evento(usuarioId, 'nao_contatar', 'criador', atual.id, 'pediu para não ser contatado (importação)');
        }
        atualizados++;
      }
    });
  });
  evento(usuarioId, 'importacao', 'base', 0, `${novos} novos, ${atualizados} atualizados, ${ignorados.length} ignorados (${origem})`);
  return { novos, atualizados, ignorados: ignorados.slice(0, 50), total_ignorados: ignorados.length };
}

/** Importa posts: uma linha por post, com o @ do criador. */
function importarPosts(linhas, { usuarioId = null, hoje = dataBR() } = {}) {
  if (!linhas.length) throw erro(400, 'A planilha de posts está vazia.');
  const mapa = mapear(Object.keys(linhas[0]), ALIAS_POSTS);
  if (!mapa.handle || !mapa.post_id) throw erro(400, 'A planilha de posts precisa das colunas handle e post_id.');
  const tocados = new Set();
  let gravados = 0;
  const ignorados = [];
  const ins = db.prepare(`INSERT INTO posts (criador_id, post_id, publicado_em, legenda, hashtags, mencoes, publi, curtidas, comentarios, tipo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(criador_id, post_id) DO UPDATE SET publicado_em = excluded.publicado_em, legenda = excluded.legenda,
      hashtags = excluded.hashtags, mencoes = excluded.mencoes, publi = excluded.publi, curtidas = excluded.curtidas,
      comentarios = excluded.comentarios, tipo = excluded.tipo`);
  transacao(() => {
    linhas.forEach((l, i) => {
      const v = k => (mapa[k] ? String(l[mapa[k]] ?? '').trim() : '');
      const c = db.prepare('SELECT id FROM criadores WHERE handle = ?').get(normalizarHandle(v('handle')));
      if (!c) { ignorados.push({ linha: i + 2, motivo: 'criador não está na base' }); return; }
      if (!v('post_id')) { ignorados.push({ linha: i + 2, motivo: 'post sem id' }); return; }
      ins.run(c.id, v('post_id'), data(v('publicado_em')), v('legenda').slice(0, 500), v('hashtags'), v('mencoes'),
        simNao(v('publi')) || 0, numero(v('curtidas')) || 0, numero(v('comentarios')) || 0, v('tipo'));
      tocados.add(c.id);
      gravados++;
    });
    for (const id of tocados) { podarPosts(id); recalcularLeitura(id, hoje); reconstruirBusca(id); }
  });
  evento(usuarioId, 'importacao', 'base', 0, `${gravados} posts de ${tocados.size} criadores`);
  return { posts: gravados, criadores: tocados.size, ignorados: ignorados.slice(0, 50), total_ignorados: ignorados.length };
}

/** Guarda só os últimos 12 posts (minimização: só o que a classificação usa). */
function podarPosts(criadorId) {
  db.prepare(`DELETE FROM posts WHERE criador_id = ? AND id NOT IN (
    SELECT id FROM posts WHERE criador_id = ? ORDER BY publicado_em DESC, id DESC LIMIT ${MAX_POSTS})`).run(criadorId, criadorId);
}

/**
 * Recalcula o que vem dos posts: frequência, última postagem, idioma,
 * engajamento e saúde. A importação é o coletor: perfil sem posts fica
 * "nao_lido" (não leu), que é diferente de parado ou inexistente.
 */
function recalcularLeitura(criadorId, hoje = dataBR()) {
  const c = db.prepare('SELECT * FROM criadores WHERE id = ?').get(criadorId);
  const posts = db.prepare('SELECT * FROM posts WHERE criador_id = ? ORDER BY publicado_em DESC').all(criadorId);
  if (!c || !posts.length) return;
  const ultima = posts[0].publicado_em;
  const posts30 = posts.filter(p => p.publicado_em && diasEntre(p.publicado_em, hoje) <= 30).length;
  const pt = fracaoPortugues(posts.map(p => p.legenda));
  let eng = c.engajamento_pct;
  if (!eng && c.seguidores > 0) {
    const media = posts.reduce((s, p) => s + p.curtidas + p.comentarios, 0) / posts.length;
    eng = Math.round(10000 * media / c.seguidores) / 100;
  }
  let saude = 'ativo';
  if (ultima && diasEntre(ultima, hoje) > DIAS_PARADO) saude = 'parado';
  else if (pt !== null && pt < 50) saude = 'fora_do_idioma';
  db.prepare(`UPDATE criadores SET ultima_postagem_em = ?, posts_30d = ?, pt_pct = ?, engajamento_pct = ?, saude = ?,
    leitura_confiavel = 1, lido_em = ?, atualizado_em = ? WHERE id = ?`)
    .run(ultima || '', posts30, pt ?? c.pt_pct, eng || 0, saude, agora(), agora(), criadorId);
}

function reconstruirBusca(criadorId) {
  const c = db.prepare('SELECT bio FROM criadores WHERE id = ?').get(criadorId);
  const posts = db.prepare('SELECT legenda, hashtags, mencoes FROM posts WHERE criador_id = ?').all(criadorId);
  db.prepare('DELETE FROM busca_texto WHERE criador_id = ?').run(criadorId);
  db.prepare('INSERT INTO busca_texto (criador_id, texto) VALUES (?, ?)')
    .run(criadorId, [c ? c.bio : '', ...posts.map(p => [p.legenda, p.hashtags, p.mencoes].join(' '))].join('\n'));
}

/** Termos livres para o FTS5, cada um entre aspas: nada do usuário vira operador. */
const termosFts = q => String(q || '').split(/\s+/).map(t => t.replace(/"/g, '')).filter(Boolean).map(t => `"${t}"`).join(' ');

function buscar(f = {}) {
  const onde = [], args = [];
  const q = String(f.q || '').trim();
  // Busca que vira vazia depois de tirar as aspas (por exemplo, só ") quebrava o FTS5 com erro 500.
  if (q && !termosFts(q)) return { total: 0, pagina: 1, por_pagina: Math.min(200, Math.max(1, Number(f.por_pagina) || 50)), criadores: [] };
  if (q) {
    if (/^@?[a-z0-9._]+$/i.test(q) && q.length <= 30) {
      onde.push('(c.handle LIKE ? OR c.id IN (SELECT criador_id FROM busca_texto WHERE busca_texto MATCH ?))');
      args.push(q.replace(/^@/, '').toLowerCase() + '%', termosFts(q.replace(/^@/, '')));
    } else {
      onde.push('c.id IN (SELECT criador_id FROM busca_texto WHERE busca_texto MATCH ?)');
      args.push(termosFts(q));
    }
  }
  if (f.nicho) { onde.push('EXISTS (SELECT 1 FROM criador_nichos n WHERE n.criador_id = c.id AND n.nicho = ? AND n.confianca >= 60)'); args.push(f.nicho); }
  if (f.min) { onde.push('c.seguidores >= ?'); args.push(Number(f.min)); }
  if (f.max) { onde.push('c.seguidores <= ?'); args.push(Number(f.max)); }
  if (f.uf) { onde.push('c.uf = ?'); args.push(String(f.uf).toUpperCase()); }
  if (f.saude) { onde.push('c.saude = ?'); args.push(f.saude); }
  if (f.classificacao === 'pendente') onde.push("c.classificacao_status = ''");
  else if (f.classificacao) { onde.push('c.classificacao_status = ?'); args.push(f.classificacao); }
  const where = onde.length ? 'WHERE ' + onde.join(' AND ') : '';
  const porPagina = Math.min(200, Math.max(1, Number(f.por_pagina) || 50));
  const pagina = Math.max(1, Number(f.pagina) || 1);
  const total = db.prepare(`SELECT count(*) AS n FROM criadores c ${where}`).get(...args).n;
  const linhas = db.prepare(`SELECT c.id, c.handle, c.nome, c.cidade, c.uf, c.seguidores, c.engajamento_pct, c.saude,
      c.classificacao_status, c.classificado_em, c.nao_contatar, c.escopo_ia, c.escopo_contato, c.origem,
      (SELECT group_concat(n.nicho || ':' || n.confianca || ':' || n.origem, ',') FROM criador_nichos n
        WHERE n.criador_id = c.id AND n.confianca > 0) AS nichos
    FROM criadores c ${where} ORDER BY c.seguidores DESC, c.id LIMIT ? OFFSET ?`).all(...args, porPagina, (pagina - 1) * porPagina);
  return { total, pagina, por_pagina: porPagina, criadores: linhas.map(l => ({ ...l, nichos: lerNichosResumo(l.nichos) })) };
}

function lerNichosResumo(s) {
  return String(s || '').split(',').filter(Boolean).map(x => {
    const [nicho, conf, origem] = x.split(':');
    return { nicho, nome: taxonomia.nomeDe(nicho), confianca: Number(conf), origem };
  }).sort((a, b) => b.confianca - a.confianca);
}

function nichosDe(criadorId) {
  return db.prepare('SELECT * FROM criador_nichos WHERE criador_id = ? ORDER BY confianca DESC').all(criadorId)
    .map(n => ({ ...n, nome: taxonomia.nomeDe(n.nicho), prova: lerJson(n.prova, []) }));
}

const postsDe = criadorId => db.prepare('SELECT * FROM posts WHERE criador_id = ? ORDER BY publicado_em DESC, id DESC').all(criadorId);

function ficha(id) {
  const c = db.prepare('SELECT * FROM criadores WHERE id = ?').get(Number(id));
  if (!c) throw erro(404, 'Criador não encontrado.');
  const campanhas = db.prepare(`SELECT k.id, k.marca, k.titulo, k.status, i.decisao, i.nota, cv.status AS convite
    FROM lista_itens i JOIN campanhas k ON k.id = i.campanha_id
    LEFT JOIN convites cv ON cv.campanha_id = i.campanha_id AND cv.criador_id = i.criador_id
    WHERE i.criador_id = ? ORDER BY i.id DESC LIMIT 20`).all(c.id);
  return { criador: c, posts: postsDe(c.id), nichos: nichosDe(c.id), campanhas, eventos: eventosDe('criador', c.id) };
}

function naoContatar(id, usuarioId, motivo) {
  const c = db.prepare('SELECT id, nao_contatar FROM criadores WHERE id = ?').get(Number(id));
  if (!c) throw erro(404, 'Criador não encontrado.');
  if (c.nao_contatar) return { ja_estava: true };
  db.prepare('UPDATE criadores SET nao_contatar = 1, atualizado_em = ? WHERE id = ?').run(agora(), c.id);
  db.prepare("UPDATE convites SET status = 'encerrado' WHERE criador_id = ? AND status IN ('preparado', 'aberto')").run(c.id);
  evento(usuarioId, 'nao_contatar', 'criador', c.id, motivo || 'pediu para não ser contatado');
  return { ok: true };
}

const COLUNAS_EXPORT = ['handle', 'nome', 'cidade', 'uf', 'seguidores', 'engajamento_pct', 'saude', 'classificacao_status',
  'nichos', 'escopo_ia', 'escopo_contato', 'nao_contatar', 'email', 'whatsapp', 'origem'];

function paraExportar(f = {}) {
  const r = buscar({ ...f, por_pagina: 200, pagina: 1 });
  const saida = [];
  for (let p = 1; p <= Math.ceil(r.total / 200) && saida.length < 100000; p++) {
    const pag = p === 1 ? r : buscar({ ...f, por_pagina: 200, pagina: p });
    for (const c of pag.criadores) {
      const extra = db.prepare('SELECT email, whatsapp FROM criadores WHERE id = ?').get(c.id);
      saida.push({ ...c, ...extra, nichos: c.nichos.map(n => n.nome + ' ' + n.confianca).join(' | ') });
    }
  }
  return saida;
}

module.exports = {
  MAX_POSTS, normalizarHandle, linhaDeCabecalho, importar, importarPosts, recalcularLeitura, reconstruirBusca,
  podarPosts, buscar, ficha, nichosDe, postsDe, naoContatar, paraExportar, COLUNAS_EXPORT, ALIAS, ALIAS_POSTS, termosFts
};
