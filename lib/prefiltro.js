'use strict';
// Pré-filtro grátis: as palavras da taxonomia na bio, nas legendas e nas
// hashtags. Não chama modelo nem rede.
//
// Serve para três coisas:
//   1. ordenar quem classificar primeiro e conferir o modelo;
//   2. classificar sem modelo quando não há chave (origem "palavras",
//      confiança no máximo 70: palavra solta prova menos que leitura);
//   3. perceber mudança de assunto nos posts recentes (o frescor), quando
//      não há modelo para reler.
// Veio do módulo de nicho da origem, que julgava a bio por termos fortes,
// médios e de fora.

const { NICHOS } = require('./taxonomia');

const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const normal = s => ' ' + semAcento(s).replace(/#/g, ' ').replace(/[^a-z0-9@\s-]/g, ' ').replace(/\s+/g, ' ') + ' ';

// Expressão de várias palavras vale 2 pontos; palavra solta, 1. "slow fashion"
// diz mais sobre o nicho do que "looks".
const PADROES = NICHOS.map(n => ({
  nicho: n.id,
  termos: n.palavras.map(p => ({ peso: p.includes(' ') ? 2 : 1, rx: new RegExp('(?<=\\s)' + semAcento(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '(?=\\s)', 'g') }))
}));

/** Nichos de um texto, do mais forte para o mais fraco. */
function nichosDoTexto(texto) {
  const t = normal(texto);
  const out = [];
  for (const p of PADROES) {
    let pontos = 0;
    for (const termo of p.termos) pontos += (t.match(termo.rx) || []).length * termo.peso;
    if (pontos) out.push({ nicho: p.nicho, pontos });
  }
  return out.sort((a, b) => b.pontos - a.pontos);
}

const textoDoPost = p => [p.legenda, p.hashtags].join(' ');

/** Classificação por palavras: o nicho de cada post, depois a fração de posts por nicho. */
function classificar(bio, posts) {
  const conta = new Map();
  for (const p of posts) {
    const top = nichosDoTexto(textoDoPost(p))[0];
    if (!top) continue;
    if (!conta.has(top.nicho)) conta.set(top.nicho, []);
    conta.get(top.nicho).push(p.post_id);
  }
  const total = Math.max(1, posts.length);
  return [...conta.entries()]
    .filter(([, ids]) => ids.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 3)
    .map(([nicho, ids]) => ({ nicho, confianca: Math.min(70, Math.round(25 + 50 * ids.length / total)), prova: ids.slice(0, 3) }));
}

/** O assunto dos posts mais recentes: o nicho que domina e a fração dele. */
function assuntoRecente(posts, n = 9) {
  const recentes = [...posts].sort((a, b) => String(b.publicado_em).localeCompare(String(a.publicado_em))).slice(0, n);
  const conta = {};
  for (const p of recentes) {
    const top = nichosDoTexto(textoDoPost(p))[0];
    if (top) conta[top.nicho] = (conta[top.nicho] || 0) + 1;
  }
  const [nicho, qtd] = Object.entries(conta).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  return { nicho, fracao: recentes.length ? qtd / recentes.length : 0, posts: recentes.length };
}

module.exports = { nichosDoTexto, classificar, assuntoRecente, normal };
