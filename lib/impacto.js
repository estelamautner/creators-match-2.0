'use strict';
// Painel de impacto: valor contra custo, como o brief pede.
//
// O risco que o cliente mais citou é a IA custar mais do que os contratos que
// ela traz. Por isso o painel põe lado a lado a receita dos contratos fechados
// e o custo do Claude (por campanha e por perfil classificado), e mede a
// hipótese mais fraca do brief: uma lista boa na primeira entrega. Também
// mostra se perfis pequenos estão tendo chance (justiça) e a energia, como
// estimativa.
//
// Tudo o que é estimativa sai rotulado. Energia só aparece com um fator
// configurado e com a fonte do fator escrita: não há número oficial por token,
// e o painel não inventa um.

const { db } = require('./db');

const FAIXAS = [
  { id: '1-5k', de: 0, ate: 5000 }, { id: '5-10k', de: 5001, ate: 10000 },
  { id: '10-25k', de: 10001, ate: 25000 }, { id: '25k+', de: 25001, ate: Infinity }
];

function periodo(mes) {
  if (!mes) return { de: '0000', ate: '9999', rotulo: 'todo o período' };
  if (!/^\d{4}-\d{2}$/.test(mes)) throw Object.assign(new Error('Mês no formato AAAA-MM.'), { status: 400 });
  const [a, m] = mes.split('-').map(Number);
  const prox = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return { de: mes + '-01', ate: prox + '-01', rotulo: mes };
}

const faixaDe = s => (FAIXAS.find(f => s >= f.de && s <= f.ate) || FAIXAS[3]).id;

function resumo({ mes = '' } = {}) {
  const p = periodo(mes);
  const contratos = db.prepare(`SELECT count(*) AS n, coalesce(sum(valor_contrato), 0) AS receita FROM campanhas
    WHERE valor_contrato > 0 AND contrato_fechado_em >= ? AND contrato_fechado_em < ?`).get(p.de, p.ate);
  const gasto = db.prepare(`SELECT coalesce(sum(usd), 0) AS usd, coalesce(sum(entrada + saida + leitura + escrita), 0) AS tokens
    FROM gastos_ia WHERE em >= ? AND em < ?`).get(p.de, p.ate);
  const porUso = Object.fromEntries(db.prepare('SELECT uso, sum(usd) AS usd FROM gastos_ia WHERE em >= ? AND em < ? GROUP BY uso').all(p.de, p.ate).map(x => [x.uso, +x.usd.toFixed(4)]));
  const porCampanha = db.prepare(`SELECT g.campanha_id AS id, k.marca, k.titulo, sum(g.usd) AS usd, k.valor_contrato FROM gastos_ia g JOIN campanhas k ON k.id = g.campanha_id
    WHERE g.em >= ? AND g.em < ? GROUP BY g.campanha_id ORDER BY usd DESC`).all(p.de, p.ate).map(x => ({ ...x, usd: +x.usd.toFixed(4) }));
  const classificados = db.prepare(`SELECT count(*) AS n FROM criadores WHERE classificacao_status = 'ok' AND classificado_em >= ? AND classificado_em < ?`).get(p.de, p.ate).n;
  const custoClass = db.prepare(`SELECT coalesce(sum(usd), 0) AS usd FROM gastos_ia WHERE uso = 'classificacao' AND em >= ? AND em < ?`).get(p.de, p.ate).usd;
  const doModelo = db.prepare(`SELECT count(DISTINCT criador_id) AS n FROM criador_nichos WHERE origem = 'modelo' AND classificado_em >= ? AND classificado_em < ?`).get(p.de, p.ate).n;

  // A hipótese mais fraca do brief: a primeira lista sai boa, sem correção.
  const listas = db.prepare(`SELECT k.id, k.criado_em, k.lista_aprovada_em,
      (SELECT count(*) FROM lista_itens i WHERE i.campanha_id = k.id AND i.rodada = 1 AND i.decisao = 'corrigido') AS corrigidos
    FROM campanhas k WHERE k.lista_aprovada_em >= ? AND k.lista_aprovada_em < ?`).all(p.de, p.ate);
  const semCorrecao = listas.filter(l => !l.corrigidos).length;
  const horas = listas.map(l => (Date.parse(l.lista_aprovada_em) - Date.parse(l.criado_em)) / 36e5);

  const conv = Object.fromEntries(db.prepare(`SELECT status, count(*) AS n FROM convites WHERE enviado_em >= ? AND enviado_em < ? GROUP BY status`).all(p.de, p.ate).map(x => [x.status, x.n]));
  const enviados = Object.values(conv).reduce((a, b) => a + b, 0);

  // Justiça: quem a lista sugere e quem recebe convite, por faixa de seguidores.
  const justica = Object.fromEntries(FAIXAS.map(f => [f.id, { sugeridos: 0, convidados: 0 }]));
  for (const x of db.prepare(`SELECT c.seguidores FROM lista_itens i JOIN criadores c ON c.id = i.criador_id WHERE i.frescor = 'ok' AND i.criado_em >= ? AND i.criado_em < ?`).all(p.de, p.ate)) justica[faixaDe(x.seguidores)].sugeridos++;
  for (const x of db.prepare(`SELECT c.seguidores FROM convites cv JOIN criadores c ON c.id = cv.criador_id WHERE cv.enviado_em >= ? AND cv.enviado_em < ?`).all(p.de, p.ate)) justica[faixaDe(x.seguidores)].convidados++;

  const fator = Number(process.env.FATOR_ENERGIA_WH_POR_MTOK || 0);
  const energia = fator > 0
    ? { wh: +(gasto.tokens / 1e6 * fator).toFixed(2), fator_wh_por_milhao: fator, fonte: process.env.FONTE_FATOR_ENERGIA || 'fonte do fator não informada', estimativa: true }
    : { wh: null, motivo: 'Sem FATOR_ENERGIA_WH_POR_MTOK configurado: o painel não inventa número de energia.', estimativa: true };

  return {
    periodo: p.rotulo,
    contratos: { fechados: contratos.n, receita_brl: contratos.receita, base: 'lançado pelo vendedor em cada campanha' },
    custo_ia: { usd: +gasto.usd.toFixed(4), por_uso: porUso, por_campanha: porCampanha, base: 'medido pelo usage de cada chamada' },
    classificacao: { perfis: classificados, pelo_modelo: doModelo, usd_por_perfil: doModelo ? +(custoClass / doModelo).toFixed(6) : null, base: 'medido' },
    listas: {
      aprovadas: listas.length, sem_correcao: semCorrecao, taxa_sem_correcao: listas.length ? +(semCorrecao / listas.length).toFixed(3) : null,
      horas_ate_aprovar: horas.length ? +(horas.reduce((a, b) => a + b, 0) / horas.length).toFixed(1) : null,
      base: 'mede a hipótese mais fraca do brief: a primeira lista sai boa'
    },
    convites: { enviados, aceitos: conv.aceitou || 0, recusados: conv.recusou || 0, sem_resposta: conv.sem_resposta || 0, aguardando: conv.enviado || 0,
      taxa_aceite: enviados ? +((conv.aceitou || 0) / enviados).toFixed(3) : null },
    justica: { por_faixa: justica, base: 'perfil pequeno não pode sumir das sugestões só por ser pequeno' },
    energia,
    observacao: 'Receita em reais e custo do Claude em dólares: a comparação usa o câmbio do dia, que o painel não busca.'
  };
}

module.exports = { resumo, FAIXAS, periodo };
