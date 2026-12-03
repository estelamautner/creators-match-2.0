'use strict';
// Convites: preparar, ver, editar, copiar e abrir, enviei, respostas e lembrete.

const convites = require('../lib/convites');
const campanhas = require('../lib/campanhas');
const rodada = require('../lib/rodada');
const { ehCelular } = require('../lib/http');

module.exports = {
  'POST /api/campanha/preparar-convites': {
    trava: true,
    fn: ({ corpo, usuario }) => {
      const c = campanhas.ler(corpo.id);
      campanhas.conferirDono(c, usuario);
      return rodada.iniciar('convites:' + c.id, p => convites.prepararTodos(c.id, usuario, p));
    }
  },

  'GET /api/campanha/convites': { fn: ({ url, usuario }) => convites.listar(Number(url.searchParams.get('id')), usuario) },

  'GET /api/convite': { fn: ({ url, usuario }) => convites.ver(Number(url.searchParams.get('id')), usuario) },

  'POST /api/convite/salvar': { fn: ({ corpo, usuario }) => convites.salvar(corpo.id, corpo, usuario) },

  // Reescreve um convite que ainda não saiu (por exemplo, depois de trocar de canal para e-mail).
  'POST /api/convite/refazer': {
    trava: true,
    fn: async ({ corpo, usuario }) => {
      const atual = convites.ver(corpo.id, usuario);
      await convites.preparar(atual.convite.campanha_id, atual.convite.criador_id, usuario, { canal: corpo.canal || atual.convite.canal });
      return convites.ver(corpo.id, usuario);
    }
  },

  // Copiar e abrir: grava a edição, roda as travas no servidor e só devolve o link sem bloqueio.
  'POST /api/convite/abrir': { fn: ({ corpo, usuario, req }) => convites.abrir(corpo.id, corpo, usuario, ehCelular(req)) },

  'POST /api/convite/enviei': { fn: ({ corpo, usuario }) => convites.enviei(corpo.id, usuario) },

  'POST /api/convite/resposta': { fn: ({ corpo, usuario }) => convites.resposta(corpo.id, corpo.status, usuario) },

  'POST /api/convite/lembrete': { fn: ({ corpo, usuario, req }) => convites.lembrete(corpo.id, usuario, ehCelular(req)) },

  'POST /api/convite/lembrei': { fn: ({ corpo, usuario }) => convites.lembrei(corpo.id, usuario) }
};
