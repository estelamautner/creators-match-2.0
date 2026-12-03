'use strict';
// Popula o banco com os 2 mil criadores fictícios e a campanha de exemplo do
// brief. Recusa se a base já tiver criadores reais.
//
//   node scripts/semente.js

const semente = require('../lib/semente');
const campanhas = require('../lib/campanhas');

try {
  const r = semente.popular();
  if (r.ja_existia) console.log('A semente já estava no banco.');
  else console.log(`${r.criadores} criadores fictícios criados:`, r.grupos);
  const c = campanhas.criarExemplo();
  if (c) console.log(`Campanha de exemplo criada (id ${c}), em rascunho.`);
} catch (e) {
  console.error('Não populei: ' + e.message);
  process.exit(1);
}
