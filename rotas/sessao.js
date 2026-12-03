'use strict';
// Entrar, sair e quem sou eu.

const sessao = require('../lib/sessao');

module.exports = {
  'POST /api/login': {
    publica: true,
    fn: ({ corpo, res, ip, https }) => {
      const r = sessao.login(corpo.email, corpo.senha, ip);
      res.setHeader('set-cookie', sessao.cookieSessao(r.token, https));
      return { usuario: r.usuario };
    }
  },

  'POST /api/sair': {
    publica: true,
    fn: ({ res, https }) => {
      res.setHeader('set-cookie', sessao.cookieSaida(https));
      return { ok: true };
    }
  },

  'GET /api/eu': { fn: ({ usuario }) => ({ usuario: sessao.publico(usuario) }) },

  // Primeira instalação: só responde enquanto não existe nenhum usuário.
  'GET /api/instalacao': { publica: true, fn: () => ({ precisa: require('../lib/instalacao').precisa() }) },

  'POST /api/instalacao': {
    publica: true,
    fn: ({ corpo, res, https }) => {
      require('../lib/instalacao').criarPrimeiroAdmin(corpo);
      const r = sessao.login(corpo.email, corpo.senha, 'instalacao');
      res.setHeader('set-cookie', sessao.cookieSessao(r.token, https));
      return { usuario: r.usuario };
    }
  }
};
