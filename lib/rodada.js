'use strict';
// Molde de rodada em segundo plano, herdado da origem: a rota POST dispara
// sem esperar e responde { iniciado: true }; a rota GET devolve o progresso;
// o painel consulta de tempos em tempos e mostra a barra.
//
// Cada rodada tem a sua chave (na origem, duas rodadas dividiam a mesma
// variável e uma derrubava a outra). O resultado final vai para o banco, para
// o painel ainda mostrar o que aconteceu depois de um reinício.

const { estadoLer, estadoGravar, lerJson, agora, db, evento } = require('./db');
const { erro } = require('./http');

const rodadas = new Map();

function iniciar(chave, fn) {
  const atual = rodadas.get(chave);
  if (atual && atual.rodando) throw erro(409, 'Esta rodada já está em andamento.');
  const r = { rodando: true, inicio: agora(), progresso: { etapa: 'começando' } };
  rodadas.set(chave, r);
  r.promessa = (async () => {
    try { r.resultado = await fn(p => { r.progresso = { ...r.progresso, ...p }; }); }
    catch (e) { r.erro = e.message; if (!e.status || e.status >= 500) console.error('  [rodada ' + chave + ']', (e && e.stack) || e); }
    finally {
      r.rodando = false;
      r.fim = agora();
      estadoGravar('rodada:' + chave, JSON.stringify({ resultado: r.resultado, erro: r.erro, inicio: r.inicio, fim: r.fim }));
    }
  })();
  return { iniciado: true, chave };
}

function situacao(chave) {
  const r = rodadas.get(chave);
  if (r) return { rodando: r.rodando, progresso: r.progresso, resultado: r.resultado, erro: r.erro, inicio: r.inicio, fim: r.fim };
  return { rodando: false, ...lerJson(estadoLer('rodada:' + chave), {}) };
}

/** Para os testes e para quem precisa do resultado: espera a rodada terminar. */
async function esperar(chave) {
  const r = rodadas.get(chave);
  if (r && r.promessa) await r.promessa;
  return situacao(chave);
}

// Busca interrompida por um reinício deixava a campanha presa em "buscando".
// No boot, quem ficou assim volta para o estado de antes.
function reparar() {
  for (const c of db.prepare("SELECT id FROM campanhas WHERE status = 'buscando'").all()) {
    const temLista = db.prepare('SELECT 1 FROM lista_itens WHERE campanha_id = ? LIMIT 1').get(c.id);
    db.prepare('UPDATE campanhas SET status = ? WHERE id = ?').run(temLista ? 'em_aprovacao' : 'rascunho', c.id);
    evento(null, 'status', 'campanha', c.id, 'busca interrompida por reinício do servidor: rode de novo');
  }
}

module.exports = { iniciar, situacao, esperar, reparar };
