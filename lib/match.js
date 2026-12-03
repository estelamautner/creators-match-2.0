'use strict';
// O match: dos critérios da campanha até a lista, com o porquê de cada nome.
//
//   1. Filtros duros, em SQL: faixa de seguidores, cidade ou UF, consentimento
//      de IA e de contato, "não contatar", saúde ativa, conflito de marca,
//      quem já está nesta campanha.
//   2. Nota em código, com os componentes à vista: nicho, prova de marca de
//      referência (o padrão da caça por prova da origem: o post é a prova),
//      engajamento para a faixa e atividade. Seguidor não pesa dentro da
//      faixa: perfil pequeno não pode perder só por ser pequeno.
//   3. Frescor dos finalistas: quem tem posts novos desde a classificação é
//      relido antes de aparecer. É o que pega o caso do brief, de quem estava
//      rotulado como moda sustentável e agora posta sobre games.
//   4. Porquê: o modelo escreve uma frase citando posts, e cada citação é
//      conferida contra os posts guardados. Citação que não existe derruba o
//      porquê do modelo, e fica o porquê do código, que sempre existe.
//   5. Lista honesta: se só 18 servem para 30 pedidos, diz 18, nunca completa
//      com nome fraco, e mostra o que afrouxar e quantos nomes cada
//      afrouxamento traz.

const { db, agora, transacao, evento } = require('./db');
const taxonomia = require('./taxonomia');
const prefiltro = require('./prefiltro');
const classificador = require('./classificador');
const claude = require('./claude');
const campanhas = require('./campanhas');
const travas = require('./travas');
const { dataBR, diasEntre } = require('./datas');
const { erro } = require('./http');

const CONF_FORTE = 60;
const CONF_A_CONFERIR = 40;
const PESOS = { nicho: 0.5, marca: 0.2, engajamento: 0.15, atividade: 0.15 };
const FINALISTAS_POR_VAGA = 3;
const POSTS_NOVOS_PARA_RELER = 3;
const DIAS_PARA_RELER = 60;
const FAIXAS_ENGAJAMENTO = [{ ate: 10000, de: 2, a: 8 }, { ate: 25000, de: 1.5, a: 6 }, { ate: Infinity, de: 1, a: 4 }];

const ph = lista => lista.map(() => '?').join(',');
const minusc = s => String(s || '').toLowerCase();

/** Criadores que passam nos filtros duros, com o melhor encaixe de nicho. */
function buscarCandidatos(c, { criterios = c.criterios, minConf = CONF_FORTE, nichos = criterios.nichos } = {}) {
  const k = criterios;
  const args = [...nichos, minConf, k.seguidores_min, k.seguidores_max];
  let sql = `SELECT c.*, max(n.confianca) AS encaixe, group_concat(n.nicho) AS nichos_bate,
      max(CASE WHEN n.origem = 'humano' THEN 1 ELSE 0 END) AS humano
    FROM criadores c JOIN criador_nichos n ON n.criador_id = c.id
    WHERE n.nicho IN (${ph(nichos)}) AND n.confianca >= ?
      AND c.escopo_ia = 1 AND c.escopo_contato = 1 AND c.nao_contatar = 0 AND c.saude = 'ativo'
      AND c.seguidores BETWEEN ? AND ?`;
  if (k.ufs && k.ufs.length) { sql += ` AND c.uf IN (${ph(k.ufs)})`; args.push(...k.ufs); }
  if (k.cidades && k.cidades.length) { sql += ` AND lower(c.cidade) IN (${ph(k.cidades)})`; args.push(...k.cidades.map(minusc)); }
  if (k.exclusoes && k.exclusoes.length) { sql += ` AND c.handle NOT IN (${ph(k.exclusoes)})`; args.push(...k.exclusoes); }
  sql += ' AND c.id NOT IN (SELECT criador_id FROM lista_itens WHERE campanha_id = ?)';
  args.push(c.id);
  if (k.concorrentes && k.concorrentes.length) {
    // Conflito de marca: quem tem convite em aberto de uma concorrente fica fora.
    sql += ` AND c.id NOT IN (SELECT cv.criador_id FROM convites cv JOIN campanhas k2 ON k2.id = cv.campanha_id
      WHERE k2.id != ? AND k2.status NOT IN ('encerrada', 'concluida') AND cv.status IN ('preparado', 'aberto', 'enviado', 'aceitou')
      AND lower(k2.marca) IN (${ph(k.concorrentes)}))`;
    args.push(c.id, ...k.concorrentes.map(minusc));
  }
  return db.prepare(sql + ' GROUP BY c.id').all(...args);
}

/** Posts que mencionam as marcas de referência: a prova de quem já trabalha com marca parecida. */
function provaDeMarca(candidatos, marcas) {
  const mapa = new Map();
  if (!marcas || !marcas.length || !candidatos.length) return mapa;
  const ids = JSON.stringify(candidatos.map(c => c.id));
  for (const m of marcas) {
    const nome = '%' + minusc(m) + '%', arroba = '%@' + minusc(m).replace(/\s+/g, '') + '%';
    const linhas = db.prepare(`SELECT criador_id, post_id, publi, publicado_em FROM posts WHERE criador_id IN (SELECT value FROM json_each(?))
      AND (lower(legenda) LIKE ? OR lower(mencoes) LIKE ? OR lower(legenda) LIKE ?) ORDER BY publi DESC, publicado_em DESC`).all(ids, nome, arroba, arroba);
    for (const l of linhas) if (!mapa.has(l.criador_id)) mapa.set(l.criador_id, { marca: m, post_id: l.post_id, publi: !!l.publi, data: l.publicado_em });
  }
  return mapa;
}

function notaEngajamento(seguidores, eng) {
  const f = FAIXAS_ENGAJAMENTO.find(x => seguidores <= x.ate);
  if (!eng) return { nota: 0 };
  if (eng < f.de) return { nota: Math.round(100 * eng / f.de) };
  if (eng <= f.a * 2) return { nota: 100 };
  return { nota: 40, alerta: 'Engajamento muito acima do comum para a faixa: confira se não é comprado.' };
}

function notaAtividade(posts30, ultima, hoje) {
  const freq = Math.min(100, Math.round(100 * posts30 / 8));
  const dias = ultima ? diasEntre(ultima, hoje) : 999;
  const recencia = dias <= 7 ? 100 : dias <= 30 ? 70 : dias <= 60 ? 40 : 0;
  return Math.round((freq + recencia) / 2);
}

function componentes(c, ctx) {
  const marca = ctx.provaMarca.get(c.id);
  const eng = notaEngajamento(c.seguidores, c.engajamento_pct);
  const comp = {
    nicho: Math.min(100, c.encaixe), marca: marca ? (marca.publi ? 100 : 70) : 0,
    engajamento: eng.nota, atividade: notaAtividade(c.posts_30d, c.ultima_postagem_em, ctx.hoje)
  };
  comp.total = Math.round(10 * (PESOS.nicho * comp.nicho + PESOS.marca * comp.marca + PESOS.engajamento * comp.engajamento + PESOS.atividade * comp.atividade)) / 10;
  if (eng.alerta) comp.alerta = eng.alerta;
  if (marca) comp.prova_marca = marca;
  return comp;
}

/** O perfil ainda fala do nicho em que foi classificado? */
async function frescor(c, ctx) {
  if (c.humano) return { frescor: 'ok', motivo: 'rótulo conferido por pessoa' };
  const posts = classificador.postsDe(c.id);
  const desde = String(c.classificado_em || '').slice(0, 10);
  const novos = posts.filter(p => p.publicado_em > desde).length;
  const antigo = !desde || diasEntre(desde, ctx.hoje) > DIAS_PARA_RELER;
  if (novos < POSTS_NOVOS_PARA_RELER && !antigo) return { frescor: 'ok', motivo: 'sem posts novos desde a classificação' };
  const r = claude.disponivel()
    ? await classificador.classificarUm(c.id, { campanhaId: ctx.campanhaId, motivo: 'frescor de finalista' })
    : classificador.porPalavras(c.id, { motivo: 'frescor de finalista' });
  const bate = r.nichos.filter(n => ctx.nichos.includes(n.nicho) && n.confianca >= ctx.minConf);
  if (bate.length) return { frescor: 'ok', motivo: `relido agora (${r.origem || 'palavras'})`, encaixe: Math.max(...bate.map(n => n.confianca)) };
  const agoraE = r.nichos[0] ? taxonomia.nomeDe(r.nichos[0].nicho) : (prefiltro.assuntoRecente(posts).nicho ? taxonomia.nomeDe(prefiltro.assuntoRecente(posts).nicho) : 'outro assunto');
  return { frescor: 'mudou', motivo: `Mudou de assunto: dos ${posts.length} posts guardados, os ${novos} mais novos levaram a classificação para ${agoraE}.` };
}

const trecho = (t, n = 70) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };

/** O porquê do código: sempre existe, sempre cita posts reais. */
function porqueDoCodigo(c, comp, ctx) {
  const rotulos = db.prepare(`SELECT * FROM criador_nichos WHERE criador_id = ? AND nicho IN (${ph(ctx.nichos)}) ORDER BY confianca DESC`).all(c.id, ...ctx.nichos);
  const r = rotulos[0];
  const prova = r ? JSON.parse(r.prova || '[]') : [];
  const posts = new Map(classificador.postsDe(c.id).map(p => [p.post_id, p]));
  const exemplo = prova.map(id => posts.get(id)).find(Boolean);
  const partes = [];
  if (r) partes.push(`${taxonomia.nomeDe(r.nicho)} com confiança ${r.confianca}${r.origem === 'humano' ? ' (conferido por pessoa)' : ''}` + (exemplo ? `, como no post de ${exemplo.publicado_em}: "${trecho(exemplo.legenda)}"` : ''));
  if (comp.prova_marca) partes.push(`menciona ${comp.prova_marca.marca} em post de ${comp.prova_marca.data}${comp.prova_marca.publi ? ', como parceria paga' : ''}`);
  partes.push(`engajamento de ${c.engajamento_pct}% e ${c.posts_30d} posts nos últimos 30 dias`);
  const citacoes = [...new Set([...prova.filter(id => posts.has(id)).slice(0, 2), ...(comp.prova_marca ? [comp.prova_marca.post_id] : [])])];
  return { porque: partes.join('; ') + '.', citacoes, origem: 'codigo' };
}

const SISTEMA_PORQUE = `TAREFA: porque
Você explica, numa frase curta, por que um criador combina com uma campanha. Quem lê é o vendedor de uma agência, que decide se aprova o nome.

Regras:
- Só afirme o que está no material do criador. Você tem legendas e hashtags, não viu as fotos nem os vídeos.
- Em "citacoes", ponha os ids exatos dos posts que sustentam a frase (de 1 a 3), como aparecem em [post ID | data].
- Não fale de número de seguidores, de cachê nem de valores.
- Se o material não sustentar o encaixe, diga isso com franqueza.
- Português do Brasil, sem travessão.
${claude.AVISO_TERCEIRO}`;
const SCHEMA_PORQUE = { type: 'object', properties: { porque: { type: 'string' }, citacoes: { type: 'array', items: { type: 'string' } } }, required: ['porque', 'citacoes'], additionalProperties: false };

async function porque(c, comp, ctx) {
  const codigo = porqueDoCodigo(c, comp, ctx);
  if (!claude.disponivel()) return codigo;
  try {
    const posts = classificador.postsDe(c.id);
    const usuario = `CAMPANHA\nMarca: ${ctx.campanha.marca}\nNichos pedidos: ${ctx.nichos.map(taxonomia.nomeDe).join(', ')}\n`
      + (ctx.campanha.criterios.marcas_referencia.length ? `Marcas de referência: ${ctx.campanha.criterios.marcas_referencia.join(', ')}\n` : '')
      + `Briefing: ${trecho(ctx.campanha.briefing, 600)}\n\n${classificador.material(c, posts)}`;
    const r = await claude.pedirJSON({ tarefa: 'porque', sistema: SISTEMA_PORQUE, usuario, schema: SCHEMA_PORQUE, maxTokens: 400, effort: 'low', uso: 'porque', campanhaId: ctx.campanhaId });
    const ids = new Set(posts.map(p => p.post_id));
    const citacoes = (r.json.citacoes || []).filter(Boolean);
    if (!r.json.porque || !citacoes.length || citacoes.some(id => !ids.has(id))) return { ...codigo, aviso: 'o porquê do modelo citou post que não existe e foi trocado pelo do código' };
    return { porque: travas.limpar(String(r.json.porque).trim()), citacoes, origem: 'modelo' };
  } catch (e) {
    if (e.teto || e.trava) throw e;
    return { ...codigo, aviso: 'o modelo falhou neste nome: ' + e.message };
  }
}

/** Critérios com um afrouxamento aplicado (o vendedor escolhe na tela). */
function afrouxar(criterios, id) {
  const k = { ...criterios };
  const opcoes = { nichos: k.nichos, minConf: CONF_FORTE };
  if (id === 'faixa') { k.seguidores_min = Math.floor(k.seguidores_min / 2); k.seguidores_max = Math.round(k.seguidores_max * 1.5); }
  else if (id === 'local') { k.ufs = []; k.cidades = []; }
  else if (id === 'vizinhos') opcoes.nichos = [...k.nichos, ...taxonomia.vizinhosDe(k.nichos)];
  else if (id === 'a_conferir') opcoes.minConf = CONF_A_CONFERIR;
  else if (id) throw erro(400, 'Afrouxamento desconhecido: ' + id);
  return { criterios: k, ...opcoes };
}

const fmt = n => n.toLocaleString('pt-BR');

/** Quantos nomes cada afrouxamento traria a mais, para a lista honesta. */
function afrouxamentos(c) {
  const out = [];
  const k = c.criterios;
  const rotulo = {
    faixa: () => `Ampliar a faixa para ${fmt(Math.floor(k.seguidores_min / 2))} a ${fmt(Math.round(k.seguidores_max * 1.5))} seguidores`,
    local: () => 'Tirar o filtro de cidade e estado',
    vizinhos: () => 'Aceitar nichos vizinhos: ' + taxonomia.vizinhosDe(k.nichos).map(taxonomia.nomeDe).join(', '),
    a_conferir: () => 'Aceitar rótulos a conferir (confiança de 40 a 59)'
  };
  for (const id of Object.keys(rotulo)) {
    if (id === 'local' && !k.ufs.length && !k.cidades.length) continue;
    if (id === 'vizinhos' && !taxonomia.vizinhosDe(k.nichos).length) continue;
    const extra = buscarCandidatos(c, afrouxar(k, id)).length;
    if (extra) out.push({ id, rotulo: rotulo[id](), extra });
  }
  return out;
}

/**
 * Uma rodada de busca. `limite` é quantos nomes servem (padrão: a meta; na
 * reposição, as vagas que faltam). `afrouxamento` é o que o vendedor escolheu.
 */
async function rodar(campanhaId, { usuarioId = null, progresso = () => {}, afrouxamento = null, limite = null } = {}) {
  const c = campanhas.ler(campanhaId);
  if (db.prepare('SELECT 1 FROM bot_campanhas WHERE campanha_id=?').get(c.id)) throw erro(409, 'Use a fila do bot para esta campanha.');
  if (!c.criterios.nichos || !c.criterios.nichos.length) throw erro(400, 'A campanha ainda não tem critérios.');
  const statusAntes = c.status;
  const rodada = (db.prepare('SELECT max(rodada) AS r FROM lista_itens WHERE campanha_id = ?').get(c.id).r || 0) + 1;
  const vagas = Math.max(1, Number(limite) || c.meta);
  campanhas.mudarStatus(c.id, 'buscando', usuarioId, `busca da rodada ${rodada}` + (afrouxamento ? ` (afrouxamento: ${afrouxamento})` : ''));
  try {
    const opcoes = afrouxar(c.criterios, afrouxamento);
    const ctx = { hoje: dataBR(), campanhaId: c.id, campanha: c, nichos: opcoes.nichos, minConf: opcoes.minConf };
    progresso({ etapa: 'filtrando a base' });
    const candidatos = buscarCandidatos(c, opcoes);
    ctx.provaMarca = provaDeMarca(candidatos, c.criterios.marcas_referencia);
    const exposicao = new Map(db.prepare('SELECT criador_id, count(*) AS n FROM convites GROUP BY criador_id').all().map(x => [x.criador_id, x.n]));
    for (const x of candidatos) x._comp = componentes(x, ctx);
    // Empate: quem recebeu menos convites antes vem primeiro (justiça com quem nunca teve chance).
    candidatos.sort((a, b) => b._comp.total - a._comp.total || (exposicao.get(a.id) || 0) - (exposicao.get(b.id) || 0) || a.id - b.id);
    const finalistas = candidatos.slice(0, vagas * FINALISTAS_POR_VAGA);
    const servem = [], barrados = [];
    for (let i = 0; i < finalistas.length && servem.length < vagas; i++) {
      progresso({ etapa: 'conferindo se o conteúdo ainda é do nicho', feitos: i, total: Math.min(finalistas.length, vagas) });
      const f = finalistas[i];
      const fr = await frescor(f, ctx);
      if (fr.frescor === 'mudou') { barrados.push({ c: f, fr }); continue; }
      if (fr.encaixe) { f.encaixe = fr.encaixe; f._comp = componentes(f, ctx); }
      servem.push({ c: f, fr });
    }
    servem.sort((a, b) => b.c._comp.total - a.c._comp.total);
    for (let i = 0; i < servem.length; i++) {
      progresso({ etapa: 'escrevendo o porquê de cada nome', feitos: i, total: servem.length });
      servem[i].pq = await porque(servem[i].c, servem[i].c._comp, ctx);
    }
    const ts = agora();
    transacao(() => {
      const ins = db.prepare(`INSERT INTO lista_itens (campanha_id, criador_id, rodada, posicao, nota, componentes, porque, porque_origem, citacoes,
        frescor, frescor_motivo, decisao, motivo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      servem.forEach((s, i) => ins.run(c.id, s.c.id, rodada, i + 1, s.c._comp.total, JSON.stringify(s.c._comp), s.pq.porque, s.pq.origem,
        JSON.stringify(s.pq.citacoes), 'ok', s.fr.motivo, 'pendente', s.pq.aviso || '', ts));
      for (const b of barrados) ins.run(c.id, b.c.id, rodada, 0, b.c._comp.total, JSON.stringify(b.c._comp), '', '', '[]', 'mudou', b.fr.motivo, 'descartado', 'barrado pelo frescor', ts);
    });
    const depois = campanhas.ler(c.id);
    const resumo = {
      rodada, pedidos: vagas, servem: servem.length, barrados_frescor: barrados.length, candidatos: candidatos.length,
      afrouxamento_usado: afrouxamento, afrouxamentos: servem.length < vagas ? afrouxamentos(depois) : [], em: ts
    };
    db.prepare('UPDATE campanhas SET resumo_busca = ?, status = ?, atualizado_em = ? WHERE id = ?').run(JSON.stringify(resumo), 'em_aprovacao', ts, c.id);
    evento(usuarioId, 'busca', 'campanha', c.id, `rodada ${rodada}: ${servem.length} de ${vagas} servem` + (barrados.length ? `, ${barrados.length} barrados por mudança de assunto` : ''));
    return resumo;
  } catch (e) {
    campanhas.mudarStatus(c.id, statusAntes === 'buscando' ? 'rascunho' : statusAntes, usuarioId, 'busca falhou: ' + e.message);
    throw e;
  }
}

/**
 * Juntar à lista os perfis que o vendedor marcou na aba Match.
 *
 * É uma rodada como a busca, só que com os nomes escolhidos à mão: quem tem
 * requisito que bloqueia (consentimento, "não contatar", concorrente, já na
 * lista) não entra; cada um passa pelo frescor e ganha o porquê; e todos
 * entram como "a decidir", porque a aprovação continua sendo do vendedor.
 * Fora da faixa ou do local entra com o aviso escrito no item.
 */
async function juntar(campanhaId, ids, { usuarioId = null, progresso = () => {} } = {}) {
  const compat = require('./compatibilidade');
  const c = campanhas.ler(campanhaId);
  if (db.prepare('SELECT 1 FROM bot_campanhas WHERE campanha_id=?').get(c.id)) throw erro(409, 'Use a fila do bot para esta campanha.');
  if (!c.criterios.nichos || !c.criterios.nichos.length) throw erro(400, 'A campanha ainda não tem critérios.');
  ids = [...new Set((ids || []).map(Number).filter(Boolean))];
  if (!ids.length) throw erro(400, 'Marque ao menos um perfil.');
  if (ids.length > 200) throw erro(400, 'No máximo 200 perfis por vez.');
  const nichos = [...c.criterios.nichos, ...taxonomia.vizinhosDe(c.criterios.nichos)];
  const ctx = { hoje: dataBR(), campanhaId: c.id, campanha: c, nichos, minConf: CONF_A_CONFERIR };
  const calculados = compat.calcular(c, { ids });
  const recusados = calculados.filter(x => !x.pode).map(x => ({ handle: x.criador.handle, motivo: x.requisitos.filter(r => r.bloqueia).map(r => r.texto).join('; ') }));
  const aceitos = calculados.filter(x => x.pode);
  const rodada = (db.prepare('SELECT max(rodada) AS r FROM lista_itens WHERE campanha_id = ?').get(c.id).r || 0) + 1;
  const linhas = new Map(db.prepare(`SELECT * FROM criadores WHERE id IN (${ph(aceitos.map(x => x.criador.id).concat(0))})`).all(...aceitos.map(x => x.criador.id), 0).map(r => [r.id, r]));
  const humanos = new Set(db.prepare(`SELECT criador_id FROM criador_nichos WHERE origem = 'humano' AND confianca > 0 AND criador_id IN (${ph(aceitos.map(x => x.criador.id).concat(0))})`)
    .all(...aceitos.map(x => x.criador.id), 0).map(r => r.criador_id));
  const entram = [], barrados = [];
  for (let i = 0; i < aceitos.length; i++) {
    progresso({ etapa: 'conferindo se o conteúdo ainda é do nicho', feitos: i, total: aceitos.length });
    const x = aceitos[i];
    const cr = { ...linhas.get(x.criador.id), encaixe: x.componentes.nicho, humano: humanos.has(x.criador.id) ? 1 : 0 };
    const fr = await frescor(cr, ctx);
    const avisos = x.requisitos.filter(r => !r.ok && !r.bloqueia).map(r => r.texto);
    if (fr.frescor === 'mudou') barrados.push({ x, cr, fr }); else entram.push({ x, cr, fr, avisos });
  }
  for (let i = 0; i < entram.length; i++) {
    progresso({ etapa: 'escrevendo o porquê de cada nome', feitos: i, total: entram.length });
    entram[i].pq = await porque(entram[i].cr, entram[i].x.componentes, ctx);
  }
  const ts = agora();
  transacao(() => {
    const ins = db.prepare(`INSERT INTO lista_itens (campanha_id, criador_id, rodada, posicao, nota, componentes, porque, porque_origem, citacoes,
      frescor, frescor_motivo, decisao, motivo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    entram.sort((a, b) => b.x.pct - a.x.pct).forEach((e, i) => ins.run(c.id, e.x.criador.id, rodada, i + 1, e.x.componentes.total, JSON.stringify(e.x.componentes),
      e.pq.porque, e.pq.origem, JSON.stringify(e.pq.citacoes), 'ok', e.fr.motivo, 'pendente',
      ['escolhido à mão no Match'].concat(e.avisos, e.pq.aviso ? [e.pq.aviso] : []).join('; '), ts));
    for (const b of barrados) ins.run(c.id, b.x.criador.id, rodada, 0, b.x.componentes.total, JSON.stringify(b.x.componentes), '', '', '[]', 'mudou', b.fr.motivo, 'descartado', 'barrado pelo frescor', ts);
  });
  if (['rascunho', 'buscando'].includes(c.status)) campanhas.mudarStatus(c.id, 'em_aprovacao', usuarioId, 'perfis juntados pelo Match');
  evento(usuarioId, 'busca', 'campanha', c.id, `Match, rodada ${rodada}: ${entram.length} perfil(is) juntado(s) à lista`
    + (barrados.length ? `, ${barrados.length} barrado(s) por mudança de assunto` : '') + (recusados.length ? `, ${recusados.length} recusado(s) pelos requisitos` : ''));
  return { rodada, juntados: entram.length, barrados_frescor: barrados.length, recusados, juntar: true };
}

/** A lista da campanha, com o criador, os posts citados e a decisão. */
function lista(campanhaId) {
  const itens = db.prepare(`SELECT i.*, c.handle, c.nome, c.cidade, c.uf, c.seguidores, c.engajamento_pct, c.classificado_em, c.origem AS origem_criador,
      u.nome AS decidido_por_nome, e.nome AS escalado_para_nome
    FROM lista_itens i JOIN criadores c ON c.id = i.criador_id
    LEFT JOIN usuarios u ON u.id = i.decidido_por LEFT JOIN usuarios e ON e.id = i.escalado_para
    WHERE i.campanha_id = ? ORDER BY i.rodada DESC, i.frescor = 'mudou', i.posicao`).all(Number(campanhaId));
  return itens.map(i => {
    const citacoes = JSON.parse(i.citacoes || '[]');
    const posts = citacoes.length
      ? db.prepare(`SELECT post_id, publicado_em, legenda, publi FROM posts WHERE criador_id = ? AND post_id IN (${ph(citacoes)})`).all(i.criador_id, ...citacoes)
      : [];
    const nichos = db.prepare('SELECT nicho, confianca, origem FROM criador_nichos WHERE criador_id = ? AND confianca > 0 ORDER BY confianca DESC').all(i.criador_id)
      .map(n => ({ ...n, nome: taxonomia.nomeDe(n.nicho) }));
    return { ...i, componentes: JSON.parse(i.componentes || '{}'), citacoes, posts_citados: posts, nichos };
  });
}

module.exports = {
  CONF_FORTE, CONF_A_CONFERIR, PESOS, POSTS_NOVOS_PARA_RELER, buscarCandidatos, provaDeMarca, componentes, frescor, porque, porqueDoCodigo,
  afrouxar, afrouxamentos, rodar, juntar, lista, notaEngajamento, notaAtividade
};
