'use strict';
// Travas de conteúdo do convite.
//
// Uma lista de regras { id, bloqueia, teste, msg }. Rodam no servidor, no
// texto gerado e no texto que o vendedor editou, na hora de abrir: bloqueio
// impede abrir até corrigir; aviso só alerta. As mesmas regras vão no prompt
// do modelo, mas o prompt só reduz o erro: a trava é a garantia.
//
// Lição da origem: a regra de conteúdo mora num lugar só e vale para todo
// caminho de envio. Lá, um caminho não passava por uma das travas e 10
// mensagens da fila saíram com o que estava proibido.

const FRASE_SAIDA = 'Se preferir não receber convites como este, é só responder "sair" que eu não escrevo mais.';
const LIMITE_DIRECT = 950;   // o Direct não aceita mais de 1.000 caracteres; 950 deixa folga

const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const normal = t => String(t || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Regras que valem para qualquer texto, inclusive o bloco da campanha.
const GLOBAIS = [
  { id: 'travessao', bloqueia: true, teste: t => /[\u2014\u2013]|\s-\s/.test(t),
    msg: 'Tem travessão. É a marca mais óbvia de texto escrito por IA: troque por vírgula ou ponto.' },
  { id: 'promessa', bloqueia: true,
    teste: /\bgarant(e|id[oa]s?|imos|o)\b|\b(sucesso|resultado|retorno|vendas?|engajamento) (garantid[oa]s?|cert[oa]s?)\b|\bsem risco\b|\bvai (bombar|viralizar|explodir)\b/i,
    msg: 'Promessa de resultado ou de ganho.' },
  { id: 'pressao', bloqueia: false, teste: /\b([uú]ltima chance|s[oó] hoje|vagas? limitadas?|n[aã]o perca|urgente|corre que)\b/i,
    msg: 'Pressão para responder rápido.' },
  { id: 'link', bloqueia: false, teste: /https?:\/\/|www\./i, msg: 'Tem link. Convite com link costuma cair em spam.' },
  { id: 'emoji', bloqueia: false, teste: /\p{Extended_Pictographic}/u, msg: 'Tem emoji.' },
  { id: 'exclamacao', bloqueia: false, teste: /!{2,}/, msg: 'Exclamação em sequência.' },
  { id: 'caixa_alta', bloqueia: false, teste: /\b[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{6,}\b/, msg: 'Palavra inteira em caixa alta.' }
];

// Número que só pode estar no bloco: dinheiro, porcentagem, prazo, data e
// quantidade de entregável.
const VALOR_FORA = /R\$|US\$|\d[\d.,]*\s*(reais|mil\b|%|k\b)|\b\d+\s*(dias?|semanas?|meses|horas?)\b|\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b|\b\d+\s*(reels?|stories|posts?|v[ií]deos?|publica[cç][oõ]es)\b/i;
const ESCOLHIDO = /\b(a marca|eles|o cliente|a empresa)\s+(j[aá]\s+)?(te\s+)?(escolheu|escolheram|selecionou|selecionaram|aprovou|aprovaram)\b|\bvoc[eê]\s+(foi|j[aá] foi|est[aá])\s+(escolhid[oa]|selecionad[oa]|aprovad[oa])\b/i;

/** Troca travessão e meia-risca por vírgula. Roda sempre, mesmo se o modelo obedeceu. */
const limpar = t => String(t || '').replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/\s+-\s+/g, ', ');

function aplicar(regras, t, bloqueios, avisos) {
  for (const r of regras) {
    const bateu = typeof r.teste === 'function' ? r.teste(t) : r.teste.test(t);
    if (bateu) (r.bloqueia ? bloqueios : avisos).push(r.msg);
  }
}

/** O bloco passa pelas regras globais ao ser gravado: o que barra nele barraria todo convite. */
function conferirBloco(bloco) {
  const bloqueios = [], avisos = [];
  aplicar(GLOBAIS, normal(bloco), bloqueios, avisos);
  return { ok: !bloqueios.length, bloqueios, avisos };
}

function juntarPartes(pecas, sep, limite) {
  const out = [];
  let atual = '';
  for (const p of pecas) {
    const junto = atual ? atual + sep + p : p;
    if (junto.length <= limite) atual = junto;
    else { if (atual) out.push(atual); atual = p; }
  }
  if (atual) out.push(atual);
  return out;
}

/** Corta em mensagens de até `limite` caracteres, entre parágrafos; se não couber, por linha, depois por palavra. */
function partes(texto, limite = LIMITE_DIRECT) {
  const t = normal(texto);
  if (t.length <= limite) return t ? [t] : [];
  const pecas = [];
  for (const par of t.split('\n\n')) {
    if (par.length <= limite) { pecas.push(par); continue; }
    for (const l of juntarPartes(par.split('\n'), '\n', limite)) pecas.push(...(l.length <= limite ? [l] : juntarPartes(l.split(' '), ' ', limite)));
  }
  return juntarPartes(pecas, '\n\n', limite);
}

/**
 * Confere um convite. ctx: { bloco, editado, assinatura, concorrentes, citacoes,
 * postIds, legendas, criador: { cidade, seguidores }, canal, semBloco }.
 */
function conferir(texto, ctx = {}) {
  const t = normal(texto);
  const bloqueios = [], avisos = [];
  aplicar(GLOBAIS, t, bloqueios, avisos);
  const editado = !!ctx.editado;
  const bloco = normal(ctx.bloco);
  const assinatura = normal(ctx.assinatura);
  const temBloco = !!bloco && t.includes(bloco);
  // O lembrete não leva o bloco: semBloco pula só essa conferência.
  if (!ctx.semBloco) {
    if (!bloco) bloqueios.push('A campanha ainda não tem bloco fixo (cachê, entregáveis, datas).');
    else if (!temBloco) (editado ? avisos : bloqueios).push('O bloco da campanha não está inteiro: confira se cachê, entregáveis e datas saíram exatamente como na campanha.');
  }
  let fora = temBloco ? t.replace(bloco, ' ') : t;
  if (assinatura) fora = fora.split(assinatura).join(' ');
  fora = fora.split(FRASE_SAIDA).join(' ');
  // Só a regra de número perdoa citação, e só a citação que é trecho de uma
  // legenda guardada (um post pode falar "30 dias de looks"). Antes qualquer
  // texto entre aspas escapava de todas as regras: concorrente, "você foi
  // escolhida" e valor passavam se estivessem entre aspas.
  const legendas = (ctx.legendas || []).map(l => semAcento(l).replace(/\s+/g, ' '));
  const citacaoReal = q => { const n = semAcento(q).replace(/…$/, '').replace(/\s+/g, ' ').trim(); return n.length >= 8 && legendas.some(l => l.includes(n)); };
  const semCitacoes = fora.replace(/"([^"]*)"|“([^”]*)”/g, (m, a, b) => (citacaoReal(a ?? b) ? ' ' : m));
  if (VALOR_FORA.test(semCitacoes)) (editado ? avisos : bloqueios).push('Tem número, valor ou prazo fora do bloco. Isso só pode aparecer no bloco, do jeito que foi aprovado.');
  if (/\bexclusividade\b|\bexclusiv[oa]s?\b/i.test(fora)) bloqueios.push('Fala de exclusividade fora do bloco.');
  if (ESCOLHIDO.test(fora)) bloqueios.push('Diz que a marca já escolheu a pessoa. É um convite: ela ainda vai responder.');
  for (const c of ctx.concorrentes || []) {
    if (c && new RegExp('\\b' + escRe(semAcento(c)) + '\\b').test(semAcento(fora))) bloqueios.push(`Cita a marca concorrente "${c}".`);
  }
  if (!assinatura) bloqueios.push('Você ainda não tem assinatura: escreva a sua em Minha conta (clique no seu nome no topo).');
  else if (!t.includes(assinatura)) bloqueios.push('Não diz quem está escrevendo: falta a sua assinatura.');
  if (!/responder "?sair"?/.test(semAcento(t))) bloqueios.push('Falta a frase de saída para quem não quer mais receber convites.');
  if (!editado && Array.isArray(ctx.citacoes)) {
    const guardados = new Set(ctx.postIds || []);
    const ruins = ctx.citacoes.filter(c => !guardados.has(c));
    if (ruins.length) bloqueios.push('Cita post que não está entre os guardados: ' + ruins.join(', ') + '. Confira antes de enviar.');
    if (!ctx.citacoes.length) avisos.push('A abertura não cita nenhum post da pessoa.');
  }
  if (ctx.criador) {
    if (ctx.criador.cidade && new RegExp('\\b' + escRe(semAcento(ctx.criador.cidade)) + '\\b').test(semAcento(fora))) avisos.push('Cita a cidade da pessoa.');
    if (ctx.criador.seguidores && fora.replace(/[.\s]/g, '').includes(String(ctx.criador.seguidores))) avisos.push('Cita o número de seguidores.');
  }
  if (ctx.canal === 'instagram') {
    const n = partes(t).length;
    if (n > 1) avisos.push(`No Direct vai em ${n} mensagens (o limite é de 1.000 caracteres): copie cada parte pelo botão dela.`);
  } else if (ctx.canal === 'whatsapp' && t.length > 1500) avisos.push('Longa para WhatsApp (' + t.length + ' caracteres).');
  else if (ctx.canal === 'email' && t.length > 2500) avisos.push('E-mail longo (' + t.length + ' caracteres).');
  return { ok: !bloqueios.length, bloqueios: [...new Set(bloqueios)], avisos: [...new Set(avisos)] };
}

module.exports = { FRASE_SAIDA, LIMITE_DIRECT, GLOBAIS, VALOR_FORA, conferir, conferirBloco, limpar, partes, normal };
