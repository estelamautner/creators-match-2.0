'use strict';
// O agente de reposição, pedido no brief: "se não aceitarem o suficiente, a
// plataforma procura nomes novos e pede ao usuário para aprovar de novo".
//
// Ele busca e propõe; nunca convida. Os nomes novos entram na lista como
// pendentes, e a campanha mostra "Decidir N nomes" para o vendedor. Roda na
// rotina, no máximo uma vez por dia por campanha, e só quando a campanha já
// teve recusa ou falta de resposta e não há nome esperando decisão.

const { db, estadoLer, estadoGravar, evento } = require('./db');
const validacao = require('./validacao');
const match = require('./match');
const { dataBR } = require('./datas');

function candidatas() {
  // Campanha com convites pausados não ganha nomes novos até ser retomada.
  return db.prepare(`SELECT k.id FROM campanhas k WHERE k.status = 'convidando' AND k.convites_pausados = 0
    AND EXISTS (SELECT 1 FROM convites c WHERE c.campanha_id = k.id AND c.status IN ('recusou', 'sem_resposta'))
    AND NOT EXISTS (SELECT 1 FROM lista_itens i WHERE i.campanha_id = k.id AND i.decisao IN ('pendente', 'escalado'))`).all().map(r => r.id);
}

async function rodar({ hoje = dataBR() } = {}) {
  const feitas = [];
  for (const id of candidatas()) {
    const vagas = validacao.vagasAbertas(id);
    if (!vagas) continue;
    const chave = 'reposicao:' + id;
    if (estadoLer(chave) === hoje) continue;
    estadoGravar(chave, hoje);
    try {
      const r = await match.rodar(id, { limite: vagas });
      evento(null, 'reposicao', 'campanha', id, `${r.servem} nome(s) novo(s) para ${vagas} vaga(s), esperando aprovação`);
      feitas.push({ campanha: id, vagas, servem: r.servem });
    } catch (e) {
      if (e.teto || e.trava) break;
      evento(null, 'reposicao', 'campanha', id, 'reposição falhou: ' + e.message);
    }
  }
  return { campanhas: feitas };
}

module.exports = { rodar, candidatas };
