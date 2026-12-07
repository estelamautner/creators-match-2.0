'use strict';
// Convites: um por criador aprovado.
//
// O padrão da campanha da origem: o bloco fixo (cachê, entregáveis, datas,
// exclusividade, prazo) entra pelo código, igual para todos, e os números
// nunca passam pelo modelo. O modelo escreve só a abertura, citando um post
// real da pessoa, e o fechamento. Uma segunda chamada revisa o português. O
// código troca travessão por vírgula, sempre, e acrescenta a frase de saída e
// a assinatura do vendedor.
//
// O sistema não envia nada (AGENTS.md, regra 1): "Copiar e abrir" roda as
// travas no servidor e só devolve o link se não houver bloqueio; quem envia é
// o vendedor, pela conta dele, e o "Enviei" é dele. A origem aprendeu isso
// quando o envio pelo servidor marcava "Enviado" e nada saía.
//
// Criador da semente fictícia nunca abre aplicativo: um telefone inventado
// pode ser de alguém.

const { db, agora, evento, lerJson } = require('./db');
const campanhas = require('./campanhas');
const classificador = require('./classificador');
const criadores = require('./criadores');
const claude = require('./claude');
const travas = require('./travas');
const taxonomia = require('./taxonomia');
const { dataBR, somarDias, diasEntre } = require('./datas');
const { erro } = require('./http');

const ORDEM_CANAIS = ['whatsapp', 'email', 'instagram'];
const NOME_CANAL = { whatsapp: 'WhatsApp', email: 'e-mail', instagram: 'Direct do Instagram' };

function canaisDe(c) {
  const out = [];
  if (c.whatsapp) out.push('whatsapp');
  if (c.email) out.push('email');
  if (c.handle) out.push('instagram');
  return out;
}

const primeiroNome = nome => String(nome || '').trim().split(/\s+/)[0] || '';
const trecho = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };

/** O texto que sai: o que o vendedor editou, ou abertura + bloco + fechamento + saída + assinatura. */
function compor(cv, campanha, assinatura) {
  if (cv.texto_editado) return cv.texto_editado;
  return [travas.normal(cv.abertura), travas.normal(campanha.bloco), travas.normal(cv.fechamento), travas.FRASE_SAIDA, travas.normal(assinatura)]
    .filter(Boolean).join('\n\n');
}

const SISTEMA = (canal, bloco) => `TAREFA: convite
Você escreve a abertura e o fechamento de um convite de campanha de marca para um microinfluenciador, em nome do vendedor de uma agência de marketing de influência. O objetivo é uma resposta, não uma venda.

O convite sai em partes, e você escreve só duas:
1. "abertura": o texto antes do bloco da campanha.
2. O bloco com cachê, entregáveis e datas, que o sistema insere exatamente como está.
3. "fechamento": o texto depois do bloco.
Depois do fechamento, o sistema acrescenta a frase para quem não quer mais receber convites e a assinatura do vendedor. Não escreva nenhuma das duas.

ROTEIRO
"abertura", nesta ordem:
1. Uma observação específica sobre o conteúdo da pessoa, a partir de um post do material: o tema, a escolha de pauta, o jeito de fazer. Tão específica que não serviria para outra pessoa. Se o material não sustentar uma observação, cumprimente e vá para o item 2.
2. Por que a campanha combina com esse conteúdo, em uma frase ligada à observação.
3. Uma frase que apresenta a campanha da marca, terminando em dois-pontos, porque o bloco vem logo depois.
"fechamento": uma ou duas frases curtas, terminando numa pergunta que se responde com uma palavra.

FORMATO: ${canal === 'email'
    ? '"assunto" com até 60 caracteres, específico, sem número. "abertura" com 2 parágrafos curtos (60 a 120 palavras no total). "fechamento" com 1 parágrafo curto.'
    : `mensagem direta (${NOME_CANAL[canal] || canal}). "abertura" num bloco só, de 180 a 480 caracteres. "fechamento" com até 220 caracteres. "assunto" vazio.`}

REGRAS QUE NÃO PODEM SER QUEBRADAS
- Português do Brasil impecável. Tom de profissional falando com profissional, próximo e direto, sem gíria forçada.
- NUNCA use travessão, meia-risca nem hífen solto entre espaços. Use vírgula, ponto ou dois-pontos.
- Sem emoji, sem palavra inteira em caixa alta, sem exclamação em sequência, sem link.
- NÃO escreva nenhum número, valor, prazo, data, quantidade de entregável nem condição. Tudo isso está no bloco.
- Não fale de exclusividade. Não prometa resultado, aprovação nem ganho. Não pressione ("última chance", "só hoje").
- Não diga que a marca já escolheu a pessoa: é um convite, ela ainda vai responder.
- Não cite nenhuma outra marca além da marca da campanha.
- Só afirme o que está no material. Você leu legendas e hashtags, não viu fotos nem vídeos: fale do tema e da escolha de pauta, nunca do que a pessoa "disse".
- Vocativo só com o primeiro nome informado. Não cite cidade nem número de seguidores da pessoa.
- Sem elogio vago ("adoro seu conteúdo", "trabalho incrível").
- Em "citacoes", ponha o id exato de cada post que a abertura menciona ou parafraseia.
${claude.AVISO_TERCEIRO}

BLOCO DA CAMPANHA (para você saber o que ele diz; não copie, não resuma, não repita nada dele):
<<<
${bloco}
>>>`;

const SCHEMA = {
  type: 'object',
  properties: { abertura: { type: 'string' }, fechamento: { type: 'string' }, assunto: { type: 'string' }, base: { type: 'string' }, citacoes: { type: 'array', items: { type: 'string' } } },
  required: ['abertura', 'fechamento', 'assunto', 'base', 'citacoes'], additionalProperties: false
};

const SISTEMA_REVISAO = `TAREFA: revisao
Você é revisor de português do Brasil. Recebe a abertura, o fechamento e o assunto de um convite comercial, e o material em que ele se baseou. Entre a abertura e o fechamento o sistema insere um bloco fixo com as condições da campanha, que você não vê e não deve recriar.

Faça só isto:
1. Corrija ortografia, acentuação, concordância, regência, crase e pontuação.
2. Troque construção truncada ou artificial por uma frase natural, mantendo o sentido e o tamanho.
3. Tire travessão, meia-risca e hífen solto entre espaços, trocando por vírgula ou ponto.
4. Se o texto afirmar sobre a pessoa algo que NÃO está no material, reescreva a frase para ficar só com o que o material sustenta.
5. Se o texto trouxer número, valor, prazo ou condição, tire: isso fica só no bloco.

Não acrescente argumento, elogio, dado, número, link nem emoji. Mantenha o fim da abertura como está (dois-pontos, se terminar assim).
${claude.AVISO_TERCEIRO}`;
const SCHEMA_REVISAO = {
  type: 'object', properties: { abertura: { type: 'string' }, fechamento: { type: 'string' }, assunto: { type: 'string' }, problemas: { type: 'array', items: { type: 'string' } } },
  required: ['abertura', 'fechamento', 'assunto', 'problemas'], additionalProperties: false
};

/** Post para citar sem modelo: o mais recente que prova o nicho da campanha. */
function postAncora(criadorId, nichos) {
  const posts = classificador.postsDe(criadorId);
  const rot = db.prepare(`SELECT prova FROM criador_nichos WHERE criador_id = ? AND nicho IN (${nichos.map(() => '?').join(',')}) ORDER BY confianca DESC LIMIT 1`).get(criadorId, ...nichos);
  const prova = new Set(lerJson(rot && rot.prova, []));
  return posts.find(p => prova.has(p.post_id)) || posts[0] || null;
}

/** Abertura e fechamento sem modelo: curtos, sem número, citando um post real. */
function molde(criador, campanha) {
  const p = postAncora(criador.id, campanha.criterios.nichos || []);
  const nome = primeiroNome(criador.nome);
  const abertura = p
    ? `Oi${nome ? ', ' + nome : ''}, tudo bem? Vi o seu post "${trecho(p.legenda, 70)}" e ele conversa muito com a campanha que estou montando com a ${campanha.marca}:`
    : `Oi${nome ? ', ' + nome : ''}, tudo bem? Estou montando uma campanha com a ${campanha.marca} e o seu conteúdo de ${taxonomia.nomeDe((campanha.criterios.nichos || [])[0]).toLowerCase()} tem tudo a ver com ela:`;
  return { abertura, fechamento: 'Faz sentido para você participar?', assunto: `Convite para a campanha da ${campanha.marca}`.slice(0, 60),
    citacoes: p ? [p.post_id] : [], base: 'Molde sem modelo, citando o post mais recente que prova o nicho.', origem: 'molde' };
}

async function redigir(criador, campanha, item, canal) {
  const posts = classificador.postsDe(criador.id);
  const usuario = `CAMPANHA\nMarca: ${campanha.marca}\nTítulo: ${campanha.titulo}\nBriefing: ${trecho(campanha.briefing, 800)}\n`
    + `Por que este nome entrou na lista: ${item.porque}\n\nPrimeiro nome: ${primeiroNome(criador.nome)}\n${classificador.material(criador, posts)}\n\nEscreva o convite.`;
  const r = await claude.pedirJSON({ tarefa: 'convite', sistema: SISTEMA(canal, campanha.bloco), usuario, schema: SCHEMA, maxTokens: 3000, effort: 'medium', uso: 'convite', campanhaId: campanha.id });
  const rascunho = { ...r.json, origem: 'modelo', modelo: r.modelo };
  // Revisão: só é aceita se não tiver cortado o texto (revisão cortada é descartada).
  try {
    const rev = await claude.pedirJSON({ tarefa: 'convite', sistema: SISTEMA_REVISAO, schema: SCHEMA_REVISAO, maxTokens: 2000, effort: 'low', uso: 'convite', campanhaId: campanha.id,
      usuario: `ABERTURA:\n${rascunho.abertura}\nFECHAMENTO:\n${rascunho.fechamento}\nASSUNTO:\n${rascunho.assunto}\n\n${classificador.material(criador, posts)}` });
    const tam = s => String(s.abertura || '').length + String(s.fechamento || '').length;
    if (tam(rev.json) > tam(rascunho) * 0.6) Object.assign(rascunho, { abertura: rev.json.abertura, fechamento: rev.json.fechamento, assunto: rev.json.assunto || rascunho.assunto, revisao: rev.json.problemas || [] });
    else rascunho.revisao_descartada = 'a revisão veio cortada';
  } catch (e) {
    if (e.teto || e.trava) throw e;
    rascunho.revisao_descartada = 'a revisão falhou: ' + e.message;
  }
  return rascunho;
}

function contexto(cv, campanha, criador, assinatura, extra = {}) {
  return {
    bloco: campanha.bloco, editado: !!cv.texto_editado, assinatura, concorrentes: campanha.criterios.concorrentes || [],
    citacoes: lerJson(cv.citacoes, []), ...(posts => ({ postIds: posts.map(p => p.post_id), legendas: posts.map(p => p.legenda || '') }))(classificador.postsDe(criador.id)),
    criador: { cidade: criador.cidade, seguidores: criador.seguidores }, canal: cv.canal, ...extra
  };
}

function carregar(conviteId) {
  const cv = db.prepare('SELECT * FROM convites WHERE id = ?').get(Number(conviteId));
  if (!cv) throw erro(404, 'Convite não encontrado.');
  return { cv, campanha: campanhas.ler(cv.campanha_id), criador: db.prepare('SELECT * FROM criadores WHERE id = ?').get(cv.criador_id) };
}

/** Escreve e guarda o convite de um nome aprovado. */
async function preparar(campanhaId, criadorId, usuario, { canal } = {}) {
  const campanha = campanhas.ler(campanhaId);
  campanhas.conferirDono(campanha, usuario);
  if (!campanha.bloco) throw erro(400, 'A campanha ainda não tem bloco fixo (cachê, entregáveis, datas).');
  const item = db.prepare('SELECT * FROM lista_itens WHERE campanha_id = ? AND criador_id = ?').get(campanha.id, Number(criadorId));
  if (!item || item.decisao !== 'aprovado') throw erro(409, 'Só nome aprovado recebe convite.');
  const criador = db.prepare('SELECT * FROM criadores WHERE id = ?').get(Number(criadorId));
  if (criador.nao_contatar || !criador.escopo_contato) throw erro(409, 'Esta pessoa não pode ser contatada.');
  const atual = db.prepare('SELECT * FROM convites WHERE campanha_id = ? AND criador_id = ?').get(campanha.id, criador.id);
  if (atual && !['preparado', 'aberto'].includes(atual.status)) throw erro(409, 'Este convite já saiu: não reescrevo.');
  const disponiveis = canaisDe(criador);
  const c = disponiveis.includes(canal) ? canal : (atual && disponiveis.includes(atual.canal) ? atual.canal : disponiveis[0]);
  const r = claude.disponivel() ? await redigir(criador, campanha, item, c) : molde(criador, campanha);
  const cv = { abertura: travas.limpar(r.abertura), fechamento: travas.limpar(r.fechamento), assunto: travas.limpar(r.assunto || ''), texto_editado: '', canal: c, citacoes: JSON.stringify(r.citacoes || []) };
  const v = travas.conferir(compor(cv, campanha, usuario.assinatura), contexto(cv, campanha, criador, usuario.assinatura));
  const avisos = JSON.stringify({ bloqueios: v.bloqueios, avisos: v.avisos, base: r.base || '', origem: r.origem, revisao: r.revisao || [], revisao_descartada: r.revisao_descartada || '' });
  db.prepare(`INSERT INTO convites (campanha_id, criador_id, canal, assunto, abertura, fechamento, texto_editado, citacoes, avisos, modelo, status, preparado_por, criado_em)
    VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'preparado', ?, ?)
    ON CONFLICT(campanha_id, criador_id) DO UPDATE SET canal = excluded.canal, assunto = excluded.assunto, abertura = excluded.abertura,
      fechamento = excluded.fechamento, texto_editado = '', citacoes = excluded.citacoes, avisos = excluded.avisos, modelo = excluded.modelo,
      status = 'preparado', preparado_por = excluded.preparado_por`)
    .run(campanha.id, criador.id, c, cv.assunto, cv.abertura, cv.fechamento, cv.citacoes, avisos, r.modelo || r.origem, usuario.id, agora());
  evento(usuario.id, 'convite', 'campanha', campanha.id, `@${criador.handle}: convite escrito (${r.origem})` + (v.ok ? '' : `, com ${v.bloqueios.length} bloqueio(s)`));
  return db.prepare('SELECT * FROM convites WHERE campanha_id = ? AND criador_id = ?').get(campanha.id, criador.id);
}

/** Escreve os convites de todos os aprovados que ainda não têm. */
async function prepararTodos(campanhaId, usuario, progresso = () => {}) {
  const faltam = db.prepare(`SELECT i.criador_id FROM lista_itens i WHERE i.campanha_id = ? AND i.decisao = 'aprovado'
    AND NOT EXISTS (SELECT 1 FROM convites c WHERE c.campanha_id = i.campanha_id AND c.criador_id = i.criador_id) ORDER BY i.posicao`).all(Number(campanhaId));
  const r = { preparados: 0, erros: [] };
  for (let i = 0; i < faltam.length; i++) {
    progresso({ etapa: 'escrevendo os convites', feitos: i, total: faltam.length });
    try { await preparar(campanhaId, faltam[i].criador_id, usuario); r.preparados++; }
    catch (e) { if (e.teto || e.trava) throw e; r.erros.push(e.message); if (r.erros.length >= 4 && !r.preparados) break; }
  }
  return r;
}

function linkPara(canal, criador, texto, assunto, celular) {
  const enc = encodeURIComponent;
  if (canal === 'whatsapp') return celular ? `https://wa.me/${criador.whatsapp}?text=${enc(texto)}` : `https://web.whatsapp.com/send?phone=${criador.whatsapp}&text=${enc(texto)}`;
  if (canal === 'email') return celular ? `mailto:${criador.email}?subject=${enc(assunto)}&body=${enc(texto)}`
    : `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(criador.email)}&su=${enc(assunto)}&body=${enc(texto)}`;
  if (canal === 'instagram') return `https://ig.me/m/${criador.handle}`;
  return null;
}

/** Visão do convite para a tela: texto composto, travas, partes e canais. */
function ver(conviteId, usuario) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  const texto = compor(cv, campanha, usuario.assinatura);
  const v = travas.conferir(texto, contexto(cv, campanha, criador, usuario.assinatura));
  const extra = lerJson(cv.avisos, {});
  return {
    convite: { ...cv, citacoes: lerJson(cv.citacoes, []) }, texto, assunto: cv.assunto, bloqueios: v.bloqueios, avisos: v.avisos,
    base: extra.base || '', origem: extra.origem || '', editado: !!cv.texto_editado, partes: cv.canal === 'instagram' ? travas.partes(texto) : [texto],
    canais: canaisDe(criador), criador: { id: criador.id, handle: criador.handle, nome: criador.nome, origem: criador.origem }, ficticio: criador.origem === 'semente'
  };
}

/** Guarda a edição do vendedor. Texto igual ao composto não conta como edição. */
function salvar(conviteId, { texto, assunto, canal }, usuario) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  if (!['preparado', 'aberto'].includes(cv.status)) throw erro(409, 'Este convite já saiu.');
  const campos = {};
  if (canal && canal !== cv.canal) {
    if (!canaisDe(criador).includes(canal)) throw erro(400, 'Esta pessoa não tem esse canal.');
    campos.canal = canal;
  }
  if (texto !== undefined) {
    const t = travas.normal(texto);
    campos.texto_editado = t === travas.normal(compor({ ...cv, texto_editado: '' }, campanha, usuario.assinatura)) ? '' : t;
  }
  if (assunto !== undefined) campos.assunto = String(assunto).slice(0, 120);
  const ks = Object.keys(campos);
  if (ks.length) db.prepare(`UPDATE convites SET ${ks.map(k => k + ' = ?').join(', ')} WHERE id = ?`).run(...ks.map(k => campos[k]), cv.id);
  return ver(cv.id, usuario);
}

/** Copiar e abrir: grava a edição, roda as travas e só devolve o link sem bloqueio. */
function abrir(conviteId, dados, usuario, celular) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  if (criador.nao_contatar) throw erro(409, 'Esta pessoa pediu para não ser contatada.');
  if (!criador.escopo_contato) throw erro(409, 'Esta pessoa não deu consentimento para contato.');
  if (campanha.convites_pausados) throw erro(409, 'Os convites desta campanha estão pausados: retome para abrir.');
  if (!['preparado', 'aberto'].includes(cv.status)) throw erro(409, 'Este convite já saiu.');
  // O nome pode ter sido descartado ou corrigido depois de o convite ser
  // escrito: só nome aprovado abre.
  const item = db.prepare('SELECT decisao FROM lista_itens WHERE campanha_id = ? AND criador_id = ?').get(campanha.id, criador.id);
  if (!item || item.decisao !== 'aprovado') throw erro(409, 'Este nome não está mais aprovado na lista: o convite não abre.');
  if (dados.texto !== undefined || dados.canal || dados.assunto !== undefined) salvar(cv.id, dados, usuario);
  const v = ver(cv.id, usuario);
  if (v.bloqueios.length) return { ok: false, ...v };
  const ficticio = criador.origem === 'semente';
  const link = ficticio ? null : linkPara(v.convite.canal, criador, v.texto, v.assunto, celular);
  db.prepare("UPDATE convites SET status = 'aberto', aberto_em = ? WHERE id = ?").run(agora(), cv.id);
  evento(usuario.id, 'convite', 'campanha', campanha.id, `@${criador.handle}: aberto no ${NOME_CANAL[v.convite.canal]}`);
  return { ok: true, ...v, link, aviso_ficticio: ficticio ? 'Criador fictício: o convite não abre em aplicativo nenhum.' : '' };
}

/** Enviei: só depois de abrir. O lembrete vence no meio do prazo de resposta. */
function enviei(conviteId, usuario) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  if (cv.status !== 'aberto') throw erro(409, 'Use "Copiar e abrir" antes: é lá que as travas conferem o texto.');
  const prazo = campanha.criterios.prazo_resposta_dias || 4;
  const hoje = dataBR();
  db.prepare("UPDATE convites SET status = 'enviado', enviado_em = ?, enviado_por = ?, lembrete_em = ? WHERE id = ?")
    .run(agora(), usuario.id, somarDias(hoje, Math.max(1, Math.ceil(prazo / 2))), cv.id);
  evento(usuario.id, 'convite', 'campanha', campanha.id, `@${criador.handle}: enviado pelo ${NOME_CANAL[cv.canal]}`);
  evento(usuario.id, 'convite', 'criador', criador.id, `convite da campanha ${campanha.marca} enviado`);
  return { ok: true };
}

const RESPOSTAS = ['aceitou', 'recusou', 'sem_resposta', 'sair'];

function resposta(conviteId, status, usuario) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  if (!RESPOSTAS.includes(status)) throw erro(400, 'Resposta inválida.');
  if (!['enviado', 'sem_resposta', 'aceitou', 'recusou'].includes(cv.status)) throw erro(409, 'Registre o envio antes da resposta.');
  const final = status === 'sair' ? 'recusou' : status;
  db.prepare('UPDATE convites SET status = ?, respondido_em = ? WHERE id = ?').run(final, agora(), cv.id);
  if (status === 'sair') criadores.naoContatar(criador.id, usuario.id, 'pediu para sair ao responder o convite');
  evento(usuario.id, 'resposta', 'campanha', campanha.id, `@${criador.handle}: ${status === 'sair' ? 'pediu para sair' : final.replace('_', ' ')}`);
  return { ok: true, status: final };
}

/** Texto do lembrete: curto, sem bloco, com saída e assinatura. */
function lembrete(conviteId, usuario, celular) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  if (cv.status !== 'enviado') throw erro(409, 'Só convite enviado e sem resposta recebe lembrete.');
  if (campanha.convites_pausados) throw erro(409, 'Os convites desta campanha estão pausados: retome para lembrar.');
  if (criador.nao_contatar) throw erro(409, 'Esta pessoa pediu para não ser contatada.');
  const nome = primeiroNome(criador.nome);
  const texto = [`Oi${nome ? ', ' + nome : ''}, tudo bem? Passando para saber se você viu o convite da campanha da ${campanha.marca} que mandei. Se fizer sentido, me responde por aqui.`,
    travas.FRASE_SAIDA, travas.normal(usuario.assinatura)].filter(Boolean).join('\n\n');
  const v = travas.conferir(texto, { semBloco: true, editado: true, assinatura: usuario.assinatura, concorrentes: campanha.criterios.concorrentes, canal: cv.canal });
  if (v.bloqueios.length) return { ok: false, texto, bloqueios: v.bloqueios, avisos: v.avisos };
  const ficticio = criador.origem === 'semente';
  return { ok: true, texto, avisos: v.avisos, link: ficticio ? null : linkPara(cv.canal, criador, texto, 'Re: ' + cv.assunto, celular), ficticio };
}

function lembrei(conviteId, usuario) {
  const { cv, campanha, criador } = carregar(conviteId);
  campanhas.conferirDono(campanha, usuario);
  db.prepare('UPDATE convites SET lembrado_em = ? WHERE id = ?').run(agora(), cv.id);
  evento(usuario.id, 'convite', 'campanha', campanha.id, `@${criador.handle}: lembrete enviado`);
  return { ok: true };
}

/** Rotina: quem passou do prazo de resposta vira "sem resposta", e a vaga volta para reposição. */
function cadencia(hoje = dataBR()) {
  const enviados = db.prepare(`SELECT cv.*, k.criterios FROM convites cv JOIN campanhas k ON k.id = cv.campanha_id WHERE cv.status = 'enviado'`).all();
  let encerrados = 0;
  for (const cv of enviados) {
    const prazo = lerJson(cv.criterios, {}).prazo_resposta_dias || 4;
    if (diasEntre(dataBR(new Date(cv.enviado_em)), hoje) < prazo) continue;
    db.prepare("UPDATE convites SET status = 'sem_resposta', respondido_em = ? WHERE id = ?").run(agora(), cv.id);
    evento(null, 'resposta', 'campanha', cv.campanha_id, `convite ${cv.id}: sem resposta no prazo de ${prazo} dias`);
    encerrados++;
  }
  return { sem_resposta: encerrados };
}

function listar(campanhaId, usuario) {
  const campanha = campanhas.ler(campanhaId);
  campanhas.conferirDono(campanha, usuario);
  const hoje = dataBR();
  const itens = db.prepare(`SELECT cv.id, cv.criador_id, cv.canal, cv.status, cv.enviado_em, cv.lembrete_em, cv.lembrado_em, cv.respondido_em, cv.avisos,
      c.handle, c.nome, c.origem, i.nota, i.porque
    FROM convites cv JOIN criadores c ON c.id = cv.criador_id
    LEFT JOIN lista_itens i ON i.campanha_id = cv.campanha_id AND i.criador_id = cv.criador_id
    WHERE cv.campanha_id = ? ORDER BY cv.id`).all(campanha.id)
    .map(x => {
      const a = lerJson(x.avisos, {});
      return { ...x, avisos: undefined, bloqueios: (a.bloqueios || []).length, lembrar: !campanha.convites_pausados && x.status === 'enviado' && x.lembrete_em && x.lembrete_em <= hoje && !x.lembrado_em };
    });
  const conta = s => itens.filter(i => i.status === s).length;
  const aprovados = db.prepare(`SELECT c.nome, c.handle, i.nota, i.porque
    FROM lista_itens i JOIN criadores c ON c.id = i.criador_id
    WHERE i.campanha_id = ? AND i.decisao = 'aprovado'
      AND NOT EXISTS (SELECT 1 FROM convites x WHERE x.campanha_id = i.campanha_id AND x.criador_id = i.criador_id)
    ORDER BY i.nota DESC, i.posicao, i.id`).all(campanha.id);
  return { itens, aprovados, progresso: { meta: campanha.meta, aceitos: conta('aceitou'), aguardando: conta('enviado'), recusados: conta('recusou'), sem_resposta: conta('sem_resposta'),
    pausado: !!campanha.convites_pausados, por_enviar: conta('preparado') + conta('aberto'), vagas_abertas: require('./validacao').vagasAbertas(campanha.id) } };
}

module.exports = {
  ORDEM_CANAIS, canaisDe, compor, molde, preparar, prepararTodos, linkPara, ver, salvar, abrir, enviei, resposta,
  lembrete, lembrei, cadencia, listar, SISTEMA, SISTEMA_REVISAO
};
