'use strict';
// Classificação da base por nicho, com prova.
//
// A base tem 250 mil perfis e nenhuma classificação. O custo é o risco que o
// cliente mais citou, então a regra é: classificar uma vez, em lote, com o
// modelo pequeno e só texto; reclassificar só o que mudou (posts novos desde a
// última classificação, ou perfil que virou finalista de uma campanha).
//
// Prova sempre: cada nicho aponta para os posts que o mostram, e o painel
// confere se esses posts existem de verdade. Nicho sem prova não vale.
// Rótulo humano (Corrigir) vale mais que o do modelo e nunca é sobrescrito.
// Sem material (menos de 3 posts com legenda), não classifica: melhor nenhum
// rótulo do que um rótulo chutado.

const { db, agora, transacao, evento, lerJson } = require('./db');
const taxonomia = require('./taxonomia');
const prefiltro = require('./prefiltro');
const claude = require('./claude');
const orcamento = require('./orcamento');
const { erro } = require('./http');

const LOTE_MAX = () => Number(process.env.CLASSIFICAR_LOTE_MAX || 5000);
const MIN_POSTS = 3;

const SISTEMA = `TAREFA: classificar
Você classifica criadores de conteúdo brasileiros por nicho, para uma agência de marketing de influência montar listas de campanha.

Nichos permitidos (use só estes ids):
${taxonomia.NICHOS.map(n => `- ${n.id}: ${n.nome} (por exemplo: ${n.palavras.slice(0, 5).join(', ')})`).join('\n')}

Regras:
- Classifique pelo que a pessoa publica nos posts, não pela bio sozinha.
- No máximo 3 nichos, do mais forte para o mais fraco. Confiança de 0 a 100: quanto do conteúdo é daquele nicho e com que clareza.
- Para cada nicho, "prova" traz os ids dos posts que mostram o nicho (até 3), exatamente como aparecem em [post ID | data].
- Conteúdo pouco ou ambíguo pede confiança baixa. Nicho sem post que prove não entra.
- Nunca rotule por religião, política, saúde, orientação sexual ou origem étnica: isso não é nicho de conteúdo.
- "alertas": avisos curtos, por exemplo conteúdo em outro idioma, perfil de marca e não de pessoa, ou conteúdo impróprio para marcas.
${claude.AVISO_TERCEIRO}`;

const SCHEMA = {
  type: 'object',
  properties: {
    nichos: { type: 'array', items: { type: 'object', properties: {
      nicho: { type: 'string', enum: taxonomia.IDS }, confianca: { type: 'integer' }, prova: { type: 'array', items: { type: 'string' } }
    }, required: ['nicho', 'confianca', 'prova'], additionalProperties: false } },
    idioma: { type: 'string' },
    alertas: { type: 'array', items: { type: 'string' } }
  },
  required: ['nichos', 'idioma', 'alertas'],
  additionalProperties: false
};

const postsDe = id => db.prepare('SELECT * FROM posts WHERE criador_id = ? ORDER BY publicado_em DESC, id DESC').all(id);
const temMaterial = posts => posts.filter(p => String(p.legenda || '').trim().length >= 20).length >= MIN_POSTS;

/** O que vai para o modelo. Telefone e e-mail nunca vão (LGPD, minimização). */
function material(criador, posts) {
  const linhas = posts.map(p => `[post ${p.post_id} | ${p.publicado_em}] ${String(p.legenda || '').replace(/\s+/g, ' ')} ${p.hashtags || ''}${p.mencoes ? ' ' + p.mencoes : ''}${p.publi ? ' (parceria paga)' : ''}`);
  return `<material_do_criador>\nBio: ${String(criador.bio || '').replace(/\s+/g, ' ')}\n${linhas.join('\n')}\n</material_do_criador>\n\nClassifique este criador.`;
}

function parametros(criador, posts) {
  return claude.montarParams({ tarefa: 'classificacao', sistema: SISTEMA, usuario: material(criador, posts), schema: SCHEMA, maxTokens: 600, effort: 'low' });
}

/** Confere a resposta: só nicho da taxonomia, confiança de 0 a 100, prova que existe. */
function interpretar(json, posts) {
  const ids = new Set(posts.map(p => p.post_id));
  const vistos = new Set();
  const out = [];
  for (const n of (json && json.nichos) || []) {
    if (!taxonomia.existe(n.nicho) || vistos.has(n.nicho)) continue;
    const prova = [...new Set((n.prova || []).filter(id => ids.has(id)))].slice(0, 3);
    if (!prova.length) continue;
    vistos.add(n.nicho);
    out.push({ nicho: n.nicho, confianca: Math.max(0, Math.min(100, Math.round(Number(n.confianca) || 0))), prova });
    if (out.length === 3) break;
  }
  return out;
}

/** Grava os rótulos de uma classificação. Rótulo humano fica como está. */
function gravar(criadorId, nichos, origem, { usuarioId = null, motivo = '' } = {}) {
  const ts = agora();
  transacao(() => {
    db.prepare("DELETE FROM criador_nichos WHERE criador_id = ? AND origem != 'humano'").run(criadorId);
    const humanos = new Set(db.prepare("SELECT nicho FROM criador_nichos WHERE criador_id = ? AND origem = 'humano'").all(criadorId).map(r => r.nicho));
    const ins = db.prepare('INSERT INTO criador_nichos (criador_id, nicho, confianca, prova, origem, versao_taxonomia, classificado_em) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const n of nichos) if (!humanos.has(n.nicho)) ins.run(criadorId, n.nicho, n.confianca, JSON.stringify(n.prova), origem, taxonomia.VERSAO, ts);
    db.prepare('UPDATE criadores SET classificado_em = ?, classificacao_status = ?, versao_taxonomia = ?, atualizado_em = ? WHERE id = ?')
      .run(ts, nichos.length ? 'ok' : 'sem_rotulo', taxonomia.VERSAO, ts, criadorId);
  });
  evento(usuarioId, 'classificado', 'criador', criadorId,
    (nichos.length ? nichos.map(n => `${taxonomia.nomeDe(n.nicho)} ${n.confianca}`).join(', ') : 'nenhum nicho com prova') + ` (${origem}${motivo ? ', ' + motivo : ''})`);
}

function marcarSemMaterial(criadorId) {
  db.prepare("UPDATE criadores SET classificacao_status = 'sem_material', atualizado_em = ? WHERE id = ?").run(agora(), criadorId);
}

/** Classificação por palavras, sem modelo e sem custo. */
function porPalavras(criadorId, opcoes = {}) {
  const c = db.prepare('SELECT * FROM criadores WHERE id = ?').get(criadorId);
  const posts = postsDe(criadorId);
  if (!temMaterial(posts)) { marcarSemMaterial(criadorId); return { status: 'sem_material', nichos: [] }; }
  const nichos = prefiltro.classificar(c.bio, posts);
  gravar(criadorId, nichos, 'palavras', opcoes);
  return { status: nichos.length ? 'ok' : 'sem_rotulo', nichos, origem: 'palavras' };
}

/** Classifica um criador agora: pelo modelo se houver chave, senão por palavras. */
async function classificarUm(criadorId, { usuarioId = null, campanhaId = null, motivo = '' } = {}) {
  const c = db.prepare('SELECT * FROM criadores WHERE id = ?').get(Number(criadorId));
  if (!c) throw erro(404, 'Criador não encontrado.');
  if (!c.escopo_ia) throw erro(409, 'Este criador não consentiu com leitura por IA.');
  if (!claude.disponivel()) return porPalavras(c.id, { usuarioId, motivo });
  const posts = postsDe(c.id);
  if (!temMaterial(posts)) { marcarSemMaterial(c.id); return { status: 'sem_material', nichos: [] }; }
  const dados = await orcamento.chamar(parametros(c, posts), { uso: 'classificacao', campanhaId });
  const nichos = interpretar(claude.lerJson(dados), posts);
  gravar(c.id, nichos, 'modelo', { usuarioId, motivo });
  return { status: nichos.length ? 'ok' : 'sem_rotulo', nichos, origem: 'modelo' };
}

/** Quem falta classificar: com consentimento de IA, nunca classificado ou de versão antiga. */
function pendentes(limite = 1000) {
  return db.prepare(`SELECT * FROM criadores WHERE escopo_ia = 1 AND nao_contatar = 0
    AND (classificacao_status IN ('', 'erro') OR (classificacao_status = 'ok' AND versao_taxonomia < ?))
    ORDER BY seguidores DESC, id LIMIT ?`).all(taxonomia.VERSAO, Number(limite));
}
const contarPendentes = () => db.prepare(`SELECT count(*) AS n FROM criadores WHERE escopo_ia = 1 AND nao_contatar = 0
  AND (classificacao_status IN ('', 'erro') OR (classificacao_status = 'ok' AND versao_taxonomia < ?))`).get(taxonomia.VERSAO).n;

/**
 * Custo estimado para classificar `n` perfis em lote. Usa a média medida
 * quando já houve classificação pelo modelo; senão estima pelo tamanho do
 * material de uma amostra dos pendentes. É estimativa e diz isso.
 */
function estimar(n) {
  const s = orcamento.situacao();
  const feitos = db.prepare("SELECT count(DISTINCT criador_id) AS n FROM criador_nichos WHERE origem = 'modelo'").get().n;
  const medido = s.por_uso.classificacao && feitos >= 50 ? s.por_uso.classificacao / feitos : null;
  let porPerfil = medido;
  if (!porPerfil) {
    const amostra = pendentes(50);
    const bytes = amostra.length ? amostra.reduce((t, c) => t + material(c, postsDe(c.id)).length, 0) / amostra.length : 3000;
    const entrada = bytes / 3.5, saida = 300;
    porPerfil = orcamento.custoDe('claude-haiku-5-5', { input_tokens: entrada, output_tokens: saida }, true).usd;
  }
  return { perfis: n, usd_por_perfil: +porPerfil.toFixed(6), usd_total: +(porPerfil * n).toFixed(2), base: medido ? 'medido' : 'estimado' };
}

/** Manda um lote para a Batch API. Acima do limite, só com confirmação. */
async function enviarLote({ limite = 1000, confirmar = false, usuarioId = null } = {}) {
  const candidatos = pendentes(Math.min(Number(limite) || 1000, 100000));
  const pedidos = [];
  for (const c of candidatos) {
    const posts = postsDe(c.id);
    if (!temMaterial(posts)) { marcarSemMaterial(c.id); continue; }
    pedidos.push({ custom_id: 'criador-' + c.id, params: parametros(c, posts) });
  }
  if (!pedidos.length) return { enviados: 0, motivo: 'nenhum criador pendente com material' };
  if (pedidos.length > LOTE_MAX() && !confirmar) {
    throw erro(409, `São ${pedidos.length} perfis, acima do limite de ${LOTE_MAX()} sem confirmação.`, { estimativa: estimar(pedidos.length), precisa_confirmar: true });
  }
  const r = await orcamento.enviarLote(pedidos, { tipo: 'classificacao' });
  db.prepare("UPDATE criadores SET classificacao_status = 'em_lote' WHERE id IN (" + pedidos.map(p => Number(p.custom_id.slice(8))).join(',') + ')').run();
  evento(usuarioId, 'lote', 'base', 0, `${pedidos.length} perfis enviados para classificação (lote ${r.id_lote}, reserva US$ ${r.reserva_usd.toFixed(2)})`);
  return { enviados: pedidos.length, ...r };
}

/** Confere os lotes de classificação em andamento e grava o que voltou. */
async function conferirLotes() {
  const lotes = db.prepare("SELECT * FROM lotes_ia WHERE status = 'enviado' AND tipo = 'classificacao'").all();
  const resumo = { lotes: lotes.length, concluidos: 0, classificados: 0, erros: 0 };
  for (const l of lotes) {
    const r = await orcamento.conferirLote(l.id_lote, { uso: 'classificacao' });
    if (!r.pronto || r.ja_conferido) continue;
    resumo.concluidos++;
    for (const item of r.resultados) {
      const id = Number(String(item.custom_id).replace('criador-', ''));
      if (!item.ok) { db.prepare("UPDATE criadores SET classificacao_status = 'erro' WHERE id = ?").run(id); resumo.erros++; continue; }
      try {
        const nichos = interpretar(claude.lerJson(item.mensagem), postsDe(id));
        gravar(id, nichos, 'modelo', { motivo: 'lote' });
        resumo.classificados++;
      } catch {
        db.prepare("UPDATE criadores SET classificacao_status = 'erro' WHERE id = ?").run(id);
        resumo.erros++;
      }
    }
  }
  return resumo;
}

/** Rótulo humano pela ficha: 100 é "é deste nicho", 0 é "não é deste nicho". */
function rotuloHumano(criadorId, nicho, eh, usuarioId, motivo) {
  if (!taxonomia.existe(nicho)) throw erro(400, 'Nicho fora da taxonomia.');
  db.prepare(`INSERT INTO criador_nichos (criador_id, nicho, confianca, prova, origem, versao_taxonomia, classificado_em)
    VALUES (?, ?, ?, '[]', 'humano', ?, ?) ON CONFLICT(criador_id, nicho) DO UPDATE SET confianca = excluded.confianca,
    origem = 'humano', prova = '[]', classificado_em = excluded.classificado_em`).run(criadorId, nicho, eh ? 100 : 0, taxonomia.VERSAO, agora());
  evento(usuarioId, 'rotulo', 'criador', criadorId, `${eh ? 'é' : 'não é'} de ${taxonomia.nomeDe(nicho)}${motivo ? ': ' + motivo : ''}`);
}

function situacao() {
  const por = db.prepare(`SELECT classificacao_status AS s, count(*) AS n FROM criadores GROUP BY classificacao_status`).all();
  const origens = db.prepare('SELECT origem, count(DISTINCT criador_id) AS n FROM criador_nichos GROUP BY origem').all();
  const lotes = db.prepare('SELECT * FROM lotes_ia WHERE tipo = ? ORDER BY id DESC LIMIT 10').all('classificacao');
  const pend = contarPendentes();
  return {
    por_status: Object.fromEntries(por.map(x => [x.s || 'pendente', x.n])),
    por_origem: Object.fromEntries(origens.map(x => [x.origem, x.n])),
    pendentes: pend, estimativa: estimar(pend), lotes, limite_sem_confirmar: LOTE_MAX(), modelo_disponivel: claude.disponivel()
  };
}

module.exports = {
  SISTEMA, SCHEMA, MIN_POSTS, material, parametros, temMaterial, interpretar, gravar, porPalavras, classificarUm,
  pendentes, contarPendentes, estimar, enviarLote, conferirLotes, rotuloHumano, situacao, postsDe, lerJson
};
