'use strict';
// Que parte das legendas está em português?
//
// Na origem, o falso positivo mais comum era o espanhol: palavra parecida,
// acento parecido. Por isso a conta compara marcas de português com marcas
// de espanhol e de inglês, legenda por legenda, e legenda sem sinal nenhum
// (só hashtag ou emoji) não entra na conta.

const PT = /\b(n[aã]o|voc[eê]|com|para|uma|isso|hoje|meu|minha|tamb[eé]m|muito|aqui|ent[aã]o|est[aá]|t[aá]|pra|gente|semana|dia|vou|fiz|mais)\b|[cç][aã]o\b|[cç][oõ]es\b/g;
const ES = /\b(el|los|las|una|pero|muy|est[aá]s|hoy|mi|ella|nosotros|y)\b|ci[oó]n\b/g;
const EN = /\b(the|and|you|with|this|my|for|today|what|your|is)\b/g;

const contar = (t, rx) => (t.match(rx) || []).length;

/** Percentual de legendas em português (0 a 100), ou null sem sinal nenhum. */
function fracaoPortugues(textos) {
  let pt = 0, comSinal = 0;
  for (const bruto of textos || []) {
    const t = ' ' + String(bruto || '').toLowerCase() + ' ';
    const p = contar(t, PT), e = contar(t, ES), i = contar(t, EN);
    if (!p && !e && !i) continue;
    comSinal++;
    if (p > e && p > i) pt++;
  }
  return comSinal ? Math.round(100 * pt / comSinal) : null;
}

module.exports = { fracaoPortugues };
