'use strict';
// A rotina que roda sozinha enquanto o serviço está de pé.
//
// Lição da origem: o timer morre com o container, então a rotina era
// reagendada a cada deploy e rodava de novo 90 segundos depois (um alvo chegou
// a ter 25 medições no mesmo dia). Aqui a última execução fica no banco, e o
// boot só roda se o intervalo já passou.

const { estadoLer, estadoGravar } = require('./db');
const backup = require('./backup');

const HORAS = Number(process.env.ROTINA_H ?? 24);

// Passos da rotina, em ordem. Cada fase acrescenta o seu; um passo que falha
// não impede os outros.
const PASSOS = [
  { nome: 'backup', fn: async () => { backup.fazer(); } },
  // Lotes de classificação que terminaram enquanto ninguém olhava.
  { nome: 'lotes', pular: () => require('./trava').ativa(), fn: () => require('./classificador').conferirLotes() },
  // Convite sem resposta no prazo vira "sem resposta", e a vaga abre.
  { nome: 'cadencia', fn: async () => require('./convites').cadencia() },
  // O agente de reposição do brief: quando faltam aceites e não há nome
  // esperando decisão, busca os próximos e deixa para o vendedor aprovar.
  // Nunca convida sozinho. No máximo uma vez por dia por campanha.
  { nome: 'reposicao', pular: () => require('./trava').ativa(), fn: () => require('./reposicao').rodar() }
];

async function rodar() {
  estadoGravar('ultima_rotina', new Date().toISOString());
  const resultado = {};
  for (const p of PASSOS) {
    if (p.pular && p.pular()) { resultado[p.nome] = 'pulado'; continue; }
    try { resultado[p.nome] = (await p.fn()) ?? 'ok'; }
    catch (e) { resultado[p.nome] = 'falhou: ' + e.message; console.error('  [Rotina] ' + p.nome + ' falhou:', e.message); }
  }
  estadoGravar('ultima_rotina_resultado', JSON.stringify(resultado));
  return resultado;
}

function agendar() {
  try { backup.fazer(); } catch (e) { console.error('  [Backup] falhou:', e.message); }
  if (!(HORAS > 0)) return;
  const ultima = estadoLer('ultima_rotina');
  const passou = !ultima || Date.now() - Date.parse(ultima) > HORAS * 3600e3;
  if (passou) setTimeout(rodar, 90e3).unref();
  else console.log('  Rotina já rodou em ' + ultima + ': este boot não repete.');
  setInterval(rodar, HORAS * 3600e3).unref();
}

module.exports = { PASSOS, rodar, agendar };
