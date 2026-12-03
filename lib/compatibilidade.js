'use strict';
// Compatibilidade de um perfil com uma campanha, em porcentagem.
//
// A porcentagem é a mesma nota da lista (lib/match.js, componentes): nicho,
// prova de marca de referência, engajamento para a faixa e atividade, com os
// mesmos pesos. Assim "bate 92%" no Match e a nota 92 na lista dizem a mesma
// coisa. Nicho vizinho do pedido conta pela metade da confiança: é encaixe,
// mas mais fraco.
//
// Ao lado da porcentagem vão os requisitos da campanha (faixa, local,
// consentimento, "não contatar", saúde, exclusão, conflito com concorrente).
// Uns impedem juntar o perfil à lista, porque protegem a pessoa ou a marca;
// outros só avisam, porque o vendedor pode escolher à mão alguém fora da faixa
// ou do local, e isso fica escrito na lista.
//
// Tudo aqui é SQL e código, sem modelo e sem custo. O frescor (o perfil ainda
// fala do nicho?) só é conferido quando o perfil entra na lista.

const { db } = require('./db');
const taxonomia = require('./taxonomia');
const match = require('./match');
const { dataBR } = require('./datas');

const PESO_VIZINHO = 0.5;
const LIMITE_CANDIDATOS = 5000;
const FAIXAS = [90, 80, 70, 60];

const ph = n => Array(n).fill('?').join(',');
const minusc = s => String(s || '').toLowerCase();

/** Ids com convite em aberto de uma concorrente da campanha: conflito de marca. */
function emConflito(c) {
  const conc = (c.criterios.concorrentes || []).map(minusc);
  if (!conc.length) return new Set();
  return new Set(db.prepare(`SELECT cv.criador_id AS id FROM convites cv JOIN campanhas k ON k.id = cv.campanha_id
    WHERE k.id != ? AND k.status NOT IN ('encerrada', 'concluida') AND cv.status IN ('preparado', 'aberto', 'enviado', 'aceitou')
    AND lower(k.marca) IN (${ph(conc.length)})`).all(c.id, ...conc).map(r => r.id));
}

const naLista = c => new Set(db.prepare('SELECT criador_id AS id FROM lista_itens WHERE campanha_id = ?').all(c.id).map(r => r.id));

/** Requisitos da campanha para um perfil. bloqueia: impede juntar; senão é aviso. */
function requisitos(cr, c, { conflito, lista }) {
  const k = c.criterios;
  const r = [];
  const add = (id, ok, texto, bloqueia) => r.push({ id, ok, texto, bloqueia: !ok && bloqueia });
  add('faixa', cr.seguidores >= k.seguidores_min && cr.seguidores <= k.seguidores_max,
    `${cr.seguidores.toLocaleString('pt-BR')} seguidores (pedido: ${k.seguidores_min.toLocaleString('pt-BR')} a ${k.seguidores_max.toLocaleString('pt-BR')})`, false);
  if (k.ufs.length || k.cidades.length) {
    const ok = (!k.ufs.length || k.ufs.includes(cr.uf)) && (!k.cidades.length || k.cidades.map(minusc).includes(minusc(cr.cidade)));
    add('local', ok, `${cr.cidade || '?'}/${cr.uf || '?'}`, false);
  }
  add('consentimento', !!(cr.escopo_ia && cr.escopo_contato), cr.escopo_ia && cr.escopo_contato ? 'consentimento de IA e de contato' : 'sem consentimento de IA ou de contato', true);
  add('nao_contatar', !cr.nao_contatar, cr.nao_contatar ? 'pediu para não ser contatado' : 'pode ser contatado', true);
  add('saude', cr.saude === 'ativo', cr.saude === 'ativo' ? 'postando' : cr.saude === 'parado' ? 'parou de postar' : 'posta fora do português', true);
  if ((k.exclusoes || []).includes(minusc(cr.handle))) add('exclusao', false, 'excluído nos critérios da campanha', true);
  if (conflito.has(cr.id)) add('concorrente', false, 'tem convite em aberto de uma concorrente', true);
  if (lista.has(cr.id)) add('lista', false, 'já está na lista desta campanha', true);
  return r;
}

/** Melhor encaixe de nicho: exato pela confiança, vizinho pela metade. */
function encaixe(rotulos, pedidos, vizinhos) {
  let melhor = { valor: 0, nicho: null, tipo: 'nenhum', confianca: 0 };
  for (const n of rotulos) {
    const v = pedidos.includes(n.nicho) ? n.confianca : vizinhos.includes(n.nicho) ? Math.round(n.confianca * PESO_VIZINHO) : 0;
    if (v > melhor.valor) melhor = { valor: v, nicho: n.nicho, tipo: pedidos.includes(n.nicho) ? 'pedido' : 'vizinho', confianca: n.confianca, origem: n.origem };
  }
  return melhor;
}

/**
 * Calcula a compatibilidade de vários perfis com uma campanha.
 * `ids` restringe a esses perfis; sem `ids`, pega os perfis com rótulo do
 * nicho pedido ou vizinho (confiança 40 ou mais), os de maior confiança primeiro.
 */
function calcular(c, { ids = null } = {}) {
  const pedidos = c.criterios.nichos || [];
  const vizinhos = taxonomia.vizinhosDe(pedidos);
  const nichos = [...pedidos, ...vizinhos];
  let linhas;
  if (ids) {
    if (!ids.length) return [];
    linhas = db.prepare(`SELECT * FROM criadores WHERE id IN (${ph(ids.length)})`).all(...ids.map(Number));
  } else {
    if (!nichos.length) return [];
    linhas = db.prepare(`SELECT c.* FROM criadores c WHERE c.id IN (
        SELECT criador_id FROM criador_nichos WHERE nicho IN (${ph(nichos.length)}) AND confianca >= ?
        GROUP BY criador_id ORDER BY max(confianca) DESC LIMIT ${LIMITE_CANDIDATOS})`).all(...nichos, match.CONF_A_CONFERIR);
  }
  if (!linhas.length) return [];
  const rotulos = new Map();
  for (const n of db.prepare(`SELECT criador_id, nicho, confianca, origem FROM criador_nichos WHERE confianca > 0 AND criador_id IN (${ph(linhas.length)})`).all(...linhas.map(l => l.id))) {
    if (!rotulos.has(n.criador_id)) rotulos.set(n.criador_id, []);
    rotulos.get(n.criador_id).push(n);
  }
  const ctx = { hoje: dataBR(), provaMarca: match.provaDeMarca(linhas, c.criterios.marcas_referencia) };
  // Sinal barato de frescor, sem modelo: posts publicados depois da última
  // classificação. É o caso do brief (rotulado moda, agora posta games): a
  // porcentagem ainda é a da classificação antiga, então o ranking avisa.
  const novos = new Map(db.prepare(`SELECT p.criador_id AS id, count(*) AS n FROM posts p JOIN criadores c ON c.id = p.criador_id
    WHERE p.criador_id IN (${ph(linhas.length)}) AND p.publicado_em > substr(c.classificado_em, 1, 10) GROUP BY p.criador_id`).all(...linhas.map(l => l.id)).map(r => [r.id, r.n]));
  const extra = { conflito: emConflito(c), lista: naLista(c) };
  return linhas.map(cr => {
    const e = encaixe(rotulos.get(cr.id) || [], pedidos, vizinhos);
    const comp = match.componentes({ ...cr, encaixe: e.valor }, ctx);
    const req = requisitos(cr, c, extra);
    if (e.tipo === 'vizinho') req.push({ id: 'nicho', ok: false, texto: `nicho vizinho: ${taxonomia.nomeDe(e.nicho)} (conta pela metade)`, bloqueia: false });
    else if (e.tipo === 'pedido' && e.confianca < match.CONF_FORTE) req.push({ id: 'nicho', ok: false, texto: `rótulo a conferir: ${taxonomia.nomeDe(e.nicho)} com confiança ${e.confianca}`, bloqueia: false });
    else if (e.tipo === 'nenhum') req.push({ id: 'nicho', ok: false, texto: 'sem rótulo do nicho pedido', bloqueia: false });
    const n = novos.get(cr.id) || 0;
    if (n >= match.POSTS_NOVOS_PARA_RELER && !(rotulos.get(cr.id) || []).some(r => r.origem === 'humano' && r.nicho === e.nicho))
      req.push({ id: 'frescor', ok: false, texto: `${n} posts novos desde a classificação: pode ter mudado de assunto (conferido ao juntar)`, bloqueia: false });
    return {
      criador: { id: cr.id, handle: cr.handle, nome: cr.nome, cidade: cr.cidade, uf: cr.uf, seguidores: cr.seguidores, engajamento_pct: cr.engajamento_pct,
        classificado_em: cr.classificado_em, origem: cr.origem },
      pct: Math.round(comp.total), componentes: comp, nicho: e.nicho ? { id: e.nicho, nome: taxonomia.nomeDe(e.nicho), tipo: e.tipo, confianca: e.confianca } : null,
      requisitos: req, pode: !req.some(x => x.bloqueia), cumpre_tudo: req.every(x => x.ok)
    };
  });
}

/** O ranking da aba Match: filtros por porcentagem mínima, contagem por faixa, página. */
function ranking(c, { min = 0, todos = false, pagina = 1, porPagina = 50 } = {}) {
  const todosItens = calcular(c).sort((a, b) => b.pct - a.pct || b.componentes.nicho - a.componentes.nicho || a.criador.id - b.criador.id);
  const validos = todos ? todosItens : todosItens.filter(i => i.pode);
  const faixas = Object.fromEntries(FAIXAS.map(f => [f, validos.filter(i => i.pct >= f).length]));
  const filtrados = validos.filter(i => i.pct >= Number(min || 0));
  porPagina = Math.min(200, Math.max(1, Number(porPagina) || 50));
  pagina = Math.max(1, Number(pagina) || 1);
  return {
    total: filtrados.length, pagina, por_pagina: porPagina, pesos: match.PESOS, peso_vizinho: PESO_VIZINHO, faixas, analisados: todosItens.length, fora: todosItens.length - todosItens.filter(i => i.pode).length,
    itens: filtrados.slice((pagina - 1) * porPagina, pagina * porPagina)
  };
}

/** Quanto um perfil bate com cada campanha aberta que a pessoa pode ver. */
function doCriador(criadorId, usuario) {
  const campanhas = require('./campanhas');
  const abertas = db.prepare("SELECT id FROM campanhas WHERE status NOT IN ('encerrada', 'concluida') ORDER BY atualizado_em DESC").all()
    .map(r => campanhas.ler(r.id))
    .filter(c => (c.criterios.nichos || []).length)
    .filter(c => { try { campanhas.conferirDono(c, usuario); return true; } catch { return false; } });
  return abertas.map(c => ({ campanha: { id: c.id, marca: c.marca, titulo: c.titulo }, ...calcular(c, { ids: [criadorId] })[0] }))
    .filter(x => x.criador)
    .sort((a, b) => b.pct - a.pct);
}

module.exports = { PESO_VIZINHO, FAIXAS, calcular, ranking, doCriador, requisitos };
