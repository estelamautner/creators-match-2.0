'use strict';
// A base de criadores: busca, ficha, importação, exportação e semente.

const criadores = require('../lib/criadores');
const csv = require('../lib/csv');
const { lerLinhas } = require('../lib/xlsx-ler');
const { erro } = require('../lib/http');

/** Converte o arquivo enviado (CSV em texto ou XLSX em base64) em objetos. */
function linhasDoArquivo(corpo, alias) {
  const { formato, conteudo } = corpo;
  if (!conteudo) throw erro(400, 'Falta o conteúdo do arquivo.');
  let brutas;
  if (formato === 'xlsx') {
    try { brutas = lerLinhas(Buffer.from(String(conteudo), 'base64')); } catch (e) { throw erro(400, 'Não consegui ler o .xlsx: ' + e.message); }
  } else {
    brutas = csv.linhasBrutas(String(conteudo));
  }
  return csv.paraObjetos(brutas, criadores.linhaDeCabecalho(brutas, alias));
}

module.exports = {
  'GET /api/criadores': {
    fn: ({ url }) => criadores.buscar(Object.fromEntries(url.searchParams))
  },

  'GET /api/criador': {
    fn: ({ url }) => criadores.ficha(url.searchParams.get('id'))
  },

  'POST /api/criadores/importar': {
    papel: 'gestor',
    fn: ({ corpo, usuario }) => {
      if (corpo.tipo === 'posts') return criadores.importarPosts(linhasDoArquivo(corpo, criadores.ALIAS_POSTS), { usuarioId: usuario.id });
      return criadores.importar(linhasDoArquivo(corpo, criadores.ALIAS), { origem: String(corpo.origem || 'importacao').slice(0, 60), usuarioId: usuario.id });
    }
  },

  'GET /api/criadores/exportar': {
    papel: 'gestor',
    fn: ({ url, res }) => {
      const texto = csv.serializar(criadores.paraExportar(Object.fromEntries(url.searchParams)), criadores.COLUNAS_EXPORT);
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="criadores.csv"' });
      res.end('﻿' + texto);
    }
  },

  'POST /api/criador/nao-contatar': {
    fn: ({ corpo, usuario }) => criadores.naoContatar(corpo.id, usuario.id, corpo.motivo)
  },

  'POST /api/criadores/semente': {
    papel: 'admin',
    fn: ({ usuario }) => {
      const r = require('../lib/semente').popular({ usuarioId: usuario.id });
      const exemplo = require('../lib/campanhas').criarExemplo(usuario.id);
      return { ...r, campanha_exemplo: exemplo };
    }
  }
};
