'use strict';
// Rotas do sistema: backup e o resumo do topo do painel.

const { db, contar, estadoLer } = require('../lib/db');
const backup = require('../lib/backup');

module.exports = {
  'GET /api/backup': {
    papel: 'admin',
    fn: ({ res }) => backup.baixar(res)
  },

  'GET /api/orcamento': {
    fn: () => {
      const orcamento = require('../lib/orcamento');
      const trava = require('../lib/trava');
      return { ...orcamento.situacao(), trava: trava.estado(), chave: orcamento.chave(), modelo_disponivel: !!process.env.ANTHROPIC_API_KEY };
    }
  },

  'GET /api/impacto': {
    fn: ({ url }) => require('../lib/impacto').resumo({ mes: url.searchParams.get('mes') || '' })
  },

  'GET /api/painel': {
    fn: () => ({
      criadores: contar('criadores'),
      classificados: db.prepare("SELECT count(*) AS n FROM criadores WHERE classificacao_status = 'ok'").get().n,
      campanhas: db.prepare("SELECT count(*) AS n FROM campanhas WHERE status NOT IN ('encerrada', 'concluida')").get().n,
      ultima_rotina: estadoLer('ultima_rotina')
    })
  }
};
