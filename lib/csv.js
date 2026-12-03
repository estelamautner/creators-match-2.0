'use strict';
// CSV sem dependência, vindo do painel de origem. Lida com campos entre
// aspas, vírgula dentro do campo e aspas escapadas (""). Aceita também ponto
// e vírgula como separador, que é o que o Excel em português grava.

function detectarSeparador(texto) {
  const primeira = texto.split('\n', 1)[0] || '';
  const fora = primeira.replace(/"[^"]*"/g, '');
  return (fora.match(/;/g) || []).length > (fora.match(/,/g) || []).length ? ';' : ',';
}

function linhasBrutas(texto) {
  const conteudo = String(texto || '').replace(/^﻿/, '');   // tira o BOM
  const sep = detectarSeparador(conteudo);
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo[i];
    if (aspas) {
      if (c === '"') { if (conteudo[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
      continue;
    }
    if (c === '"') { aspas = true; continue; }
    if (c === sep) { linha.push(campo); campo = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; continue; }
    campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter(l => l.some(v => String(v).trim() !== ''));
}

/** Converte linhas (a primeira é o cabeçalho) em objetos. */
function paraObjetos(linhas, indiceCabecalho = 0) {
  if (!linhas.length) return [];
  const cab = linhas[indiceCabecalho].map(h => String(h ?? '').trim());
  return linhas.slice(indiceCabecalho + 1).map(l => {
    const o = {};
    cab.forEach((h, i) => { if (h) o[h] = String(l[i] ?? '').trim(); });
    return o;
  });
}

const parse = texto => paraObjetos(linhasBrutas(texto));

// Injeção de fórmula: dado de criador vem de fora e o CSV abre no Excel. Um
// campo que começa com = + - @ (ou tab/CR) vira fórmula. Prefixa com
// apóstrofo, menos telefone (+5511...) e @handle simples, que são dado
// legítimo e não carregam parênteses.
const PERIGOSO = /^[=+\-@\t\r]/;
const TELEFONE = /^[+\-]?[\d\s().-]{5,}$/;
const HANDLE = /^@[A-Za-z0-9._]{1,40}$/;
const neutralizar = v => (PERIGOSO.test(v) && !TELEFONE.test(v) && !HANDLE.test(v) ? "'" + v : v);

function escapar(valor) {
  const v = neutralizar(valor === undefined || valor === null ? '' : String(valor));
  return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function serializar(registros, colunas) {
  const cols = colunas || (registros.length ? Object.keys(registros[0]) : []);
  return [cols.join(','), ...registros.map(r => cols.map(c => escapar(r[c])).join(','))].join('\n') + '\n';
}

module.exports = { parse, linhasBrutas, paraObjetos, serializar, neutralizar };
