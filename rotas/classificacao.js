'use strict';
// Classificação da base: situação, lote, conferência, palavras e rótulo humano.

const classificador = require('../lib/classificador');

module.exports = {
  'GET /api/classificacao': { fn: () => classificador.situacao() },

  // Manda os pendentes para a Batch API. Acima do limite, pede confirmação com o custo estimado.
  'POST /api/classificacao/lote': {
    papel: 'gestor', trava: true,
    fn: ({ corpo, usuario }) => classificador.enviarLote({ limite: corpo.limite, confirmar: !!corpo.confirmar, usuarioId: usuario.id })
  },

  'POST /api/classificacao/conferir': {
    papel: 'gestor', trava: true,
    fn: () => classificador.conferirLotes()
  },

  // Sem modelo e sem custo: classifica os pendentes pelas palavras da
  // taxonomia. Não sai para a internet, por isso não para com a trava.
  'POST /api/classificacao/palavras': {
    papel: 'gestor',
    fn: ({ corpo, usuario }) => {
      const lista = classificador.pendentes(Math.min(Number(corpo.limite) || 500, 20000));
      const r = { ok: 0, sem_rotulo: 0, sem_material: 0 };
      for (const c of lista) r[classificador.porPalavras(c.id, { usuarioId: usuario.id, motivo: 'em massa' }).status]++;
      return { processados: lista.length, ...r };
    }
  },

  'POST /api/criador/classificar': {
    trava: true,
    fn: ({ corpo, usuario }) => classificador.classificarUm(corpo.id, { usuarioId: usuario.id, motivo: 'pedido na ficha' })
  },

  'POST /api/criador/rotulo': {
    fn: ({ corpo, usuario }) => {
      classificador.rotuloHumano(Number(corpo.id), corpo.nicho, !!corpo.eh, usuario.id, corpo.motivo);
      return { ok: true };
    }
  }
};
