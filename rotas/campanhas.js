'use strict';
// Campanhas: criar, editar, buscar nomes, ver a lista e acompanhar a rodada.

const campanhas = require('../lib/campanhas');
const briefing = require('../lib/briefing');
const match = require('../lib/match');
const rodada = require('../lib/rodada');
const taxonomia = require('../lib/taxonomia');

const idDe = url => Number(url.searchParams.get('id'));

module.exports = {
  'GET /api/taxonomia': {
    fn: () => ({ versao: taxonomia.VERSAO, nichos: taxonomia.NICHOS.map(n => ({ id: n.id, nome: n.nome, vizinhos: n.vizinhos })) })
  },

  'GET /api/campanhas': { fn: ({ usuario }) => ({ campanhas: campanhas.listar(usuario) }) },

  'POST /api/campanhas': { fn: ({ corpo, usuario }) => ({ id: campanhas.criar(corpo, usuario) }) },

  'GET /api/campanha': { fn: ({ url, usuario }) => campanhas.detalhe(idDe(url), usuario) },

  'PATCH /api/campanha': { fn: ({ url, corpo, usuario }) => ({ campanha: campanhas.editar(idDe(url), corpo, usuario) }) },

  // Sugestão de critérios a partir do texto do briefing: volta para a tela, nunca é aplicada sozinha.
  'POST /api/campanha/criterios-do-texto': {
    trava: true,
    fn: ({ corpo }) => briefing.criteriosDoTexto(corpo.texto, { campanhaId: corpo.id || null })
  },

  'POST /api/campanha/buscar': {
    trava: true,
    fn: ({ corpo, usuario }) => {
      const c = campanhas.ler(corpo.id);
      campanhas.conferirDono(c, usuario);
      return rodada.iniciar('busca:' + c.id, p => match.rodar(c.id, { usuarioId: usuario.id, progresso: p, afrouxamento: corpo.afrouxamento || null, limite: corpo.limite || null }));
    }
  },

  // Aba Match: todos os perfis com a porcentagem de compatibilidade, sem modelo e sem custo.
  'GET /api/campanha/match': {
    fn: ({ url, usuario }) => {
      const c = campanhas.ler(idDe(url));
      campanhas.conferirDono(c, usuario);
      const q = url.searchParams;
      return require('../lib/compatibilidade').ranking(c, { min: q.get('min'), todos: q.get('todos') === '1', pagina: q.get('pagina'), porPagina: q.get('por_pagina') });
    }
  },

  // Juntar à lista os perfis marcados no Match. Roda como a busca (frescor e
  // porquê podem chamar o modelo), por isso para com a trava e usa a mesma chave.
  'POST /api/campanha/juntar': {
    trava: true,
    fn: ({ corpo, usuario }) => {
      const c = campanhas.ler(corpo.id);
      campanhas.conferirDono(c, usuario);
      return rodada.iniciar('busca:' + c.id, p => match.juntar(c.id, corpo.criadores, { usuarioId: usuario.id, progresso: p }));
    }
  },

  // Ficha do criador: quanto ele bate com cada campanha aberta.
  'GET /api/criador/match': {
    fn: ({ url, usuario }) => ({ campanhas: require('../lib/compatibilidade').doCriador(Number(url.searchParams.get('id')), usuario) })
  },

  'GET /api/rodada': { fn: ({ url }) => rodada.situacao(String(url.searchParams.get('chave') || '')) },

  'GET /api/campanha/lista': {
    fn: ({ url, usuario }) => {
      const c = campanhas.ler(idDe(url));
      campanhas.conferirDono(c, usuario);
      return { itens: match.lista(c.id), resumo: c.resumo_busca };
    }
  },

  'POST /api/lista/decidir': {
    fn: ({ corpo, usuario }) => ({ item: require('../lib/validacao').decidir(corpo.item_id, corpo, usuario) })
  },

  'GET /api/escalados': { fn: ({ usuario }) => ({ itens: require('../lib/validacao').escaladosPara(usuario.id) }) },

  'GET /api/campanha/historico': {
    fn: ({ url, usuario }) => {
      const c = campanhas.ler(idDe(url));
      campanhas.conferirDono(c, usuario);
      return { eventos: require('../lib/validacao').historico(c.id) };
    }
  },

  // Pedir mais nomes: nova rodada só com quem ainda não está na lista, para
  // as vagas que faltam (ou a quantidade pedida), com o afrouxamento escolhido.
  'POST /api/campanha/mais-nomes': {
    trava: true,
    fn: ({ corpo, usuario }) => {
      const c = campanhas.ler(corpo.id);
      campanhas.conferirDono(c, usuario);
      const limite = Number(corpo.quantidade) || require('../lib/validacao').vagasAbertas(c.id) || Math.min(10, c.meta || 10);
      return rodada.iniciar('busca:' + c.id, p => match.rodar(c.id, { usuarioId: usuario.id, progresso: p, afrouxamento: corpo.afrouxamento || null, limite }));
    }
  },

  'POST /api/campanha/exemplo': {
    papel: 'gestor',
    fn: ({ usuario }) => ({ id: campanhas.criarExemplo(usuario.id) })
  }
};
