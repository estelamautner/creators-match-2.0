'use strict';
// Teto de gasto com o Claude. TODA chamada ao modelo passa por aqui, uma a
// uma ou em lote.
//
// Herdado da origem, onde a regra do dono era "passou do teto, trava tudo".
// Para a trava valer de verdade ela não pode ser "avisar depois que gastou":
//   - antes de cada chamada calcula o PIOR caso (entrada no máximo igual aos
//     bytes do pedido mais 500, e o max_tokens inteiro de saída) e só deixa
//     passar se gasto + reservas em andamento + pior caso couber no teto;
//   - depois grava o custo REAL, lido do usage da resposta, pelo modelo que
//     respondeu;
//   - o total fica no banco, então sobrevive a deploy e a reinício.
//
// O que mudou em relação à origem:
//   - preço por faixa: o Haiku 5.5 cobra 5 vezes mais o pedido inteiro quando
//     ele passa de 100 mil tokens; o pior caso usa a faixa certa;
//   - cache cobrado pelo preço certo: escrita custa 25% acima da entrada e
//     leitura 10% dela. A origem contava tudo como entrada normal, o que
//     subestima a escrita (lá não pesava porque ela não usava cache);
//   - lote (Batch API): a reserva do lote inteiro fica gravada no banco até os
//     resultados chegarem, porque um lote leva horas e um deploy no meio não
//     pode fazer o teto esquecer dele.
//
// O teto é do painel, não da conta: gasto da mesma chave em outro lugar não
// aparece aqui. O limite da conta se configura no console da Anthropic.

const { db, agora, estadoLer, estadoGravar } = require('./db');
const { erro } = require('./http');

const API = 'https://api.anthropic.com/v1';
const VERSAO_API = '2023-06-01';
const teto = () => Number(process.env.TETO_GASTO_USD || 50);
const esperaRetry = () => Number(process.env.ESPERA_RETRY_MS ?? 1500);

// US$ por milhão de tokens, conferidos na documentação de preços em
// 26/11/2026. leitura e escrita são de cache (escrita de 5 minutos).
const PRECOS = {
  'claude-haiku-5-5': [
    { ate: 100000, entrada: 0.10, saida: 0.50, leitura: 0.01, escrita: 0.125 },
    { ate: Infinity, entrada: 0.50, saida: 2.50, leitura: 0.05, escrita: 0.625 }
  ],
  'claude-sonnet-5-5': [{ ate: Infinity, entrada: 2, saida: 10, leitura: 0.10, escrita: 2.5 }],
  'claude-opus-5-5': [{ ate: Infinity, entrada: 4, saida: 20, leitura: 0.40, escrita: 5 }],
  'claude-haiku-4-5': [{ ate: Infinity, entrada: 1, saida: 5, leitura: 0.10, escrita: 1.25 }]
};
// Modelo fora da tabela é cobrado pelo preço mais alto: o erro é sempre contra o gasto.
const MAIS_CARO = [{ ate: Infinity, entrada: 10, saida: 50, leitura: 1, escrita: 12.5 }];
const DESCONTO_LOTE = 0.5;
const USD_POR_BUSCA = 0.01;

function precoDe(modelo) {
  const m = String(modelo || '');
  const chave = Object.keys(PRECOS).sort((a, b) => b.length - a.length).find(k => m.startsWith(k));
  return chave ? PRECOS[chave] : MAIS_CARO;
}
const faixa = (tabela, entradaTotal) => tabela.find(f => entradaTotal <= f.ate) || tabela[tabela.length - 1];

/** Custo real de uma resposta, pelo usage. Em lote, entrada e saída pela metade. */
function custoDe(modelo, u = {}, lote = false) {
  const entrada = u.input_tokens || 0, saida = u.output_tokens || 0;
  const leitura = u.cache_read_input_tokens || 0;
  const escrita1h = (u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens) || 0;
  const escrita = (u.cache_creation_input_tokens || 0) - escrita1h;
  const f = faixa(precoDe(modelo), entrada + leitura + escrita + escrita1h);
  const fator = lote ? DESCONTO_LOTE : 1;
  const usd = ((entrada * f.entrada + saida * f.saida) * fator + leitura * f.leitura + escrita * f.escrita + escrita1h * f.entrada * 2) / 1e6
    + ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * USD_POR_BUSCA;
  return { usd, entrada, saida, leitura, escrita: escrita + escrita1h };
}

/**
 * Pior caso de um pedido. Um token nunca ocupa menos de um byte, então o
 * pedido não tem mais tokens de entrada do que bytes; a folga de 500 cobre o
 * que a API acrescenta. Com cache pedido, conta a entrada como escrita de
 * cache, que é o mais caro.
 */
function piorCaso(params) {
  const entrada = Buffer.byteLength(JSON.stringify(params), 'utf8') + 500;
  const f = faixa(precoDe(params.model), entrada);
  const comCache = JSON.stringify(params.system || '').includes('cache_control');
  return (entrada * Math.max(f.entrada, comCache ? f.escrita : 0) + (Number(params.max_tokens) || 0) * f.saida) / 1e6;
}

// ───────────────────────────────────────────────────────── livro

const vazio = () => ({ usd: 0, entrada: 0, saida: 0, leitura: 0, escrita: 0, chamadas: 0, desde: agora(), porUso: {}, porCampanha: {} });

let livro = null;
function ler() {
  if (livro) return livro;
  let l = null;
  try { l = JSON.parse(estadoLer('gasto_claude') || 'null'); } catch {}
  livro = l && typeof l.usd === 'number' ? { ...vazio(), ...l } : vazio();
  return livro;
}

function registrar(c, { uso = 'outro', campanhaId = null, modelo = '' } = {}) {
  db.prepare('INSERT INTO gastos_ia (em, uso, campanha_id, modelo, entrada, saida, leitura, escrita, usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(agora(), uso, campanhaId || null, modelo, Math.round(c.entrada || 0), Math.round(c.saida || 0), Math.round(c.leitura || 0), Math.round(c.escrita || 0), c.usd);
  const l = ler();
  l.usd += c.usd; l.chamadas++;
  for (const k of ['entrada', 'saida', 'leitura', 'escrita']) l[k] += c[k] || 0;
  l.porUso[uso] = (l.porUso[uso] || 0) + c.usd;
  if (campanhaId) l.porCampanha[campanhaId] = (l.porCampanha[campanhaId] || 0) + c.usd;
  estadoGravar('gasto_claude', JSON.stringify(l));
}

let emAndamento = 0;
// O que resta não paga nem uma chamada útil: vira trava total. Guarda o teto
// em que aconteceu, para que aumentar o teto desfaça.
let semVerbaNoTeto = null;
const semVerba = () => semVerbaNoTeto !== null && teto() <= semVerbaNoTeto;

const reservadoEmLotes = () => db.prepare("SELECT coalesce(sum(reserva_usd), 0) AS s FROM lotes_ia WHERE status = 'enviado'").get().s;
const cabe = reserva => ler().usd + emAndamento + reservadoEmLotes() + reserva <= teto() + 1e-9;

function erroTeto(reserva) {
  const l = ler();
  const e = erro(402, `Teto de gasto com o Claude: US$ ${l.usd.toFixed(2)} gastos de US$ ${teto().toFixed(2)}`
    + (l.usd < teto() ? `, e o que resta não cobre esta chamada (até US$ ${reserva.toFixed(4)})` : '')
    + '. Nenhuma chamada ao modelo sai até o teto ser aumentado (TETO_GASTO_USD).');
  e.teto = true;
  return e;
}

function recusar(reserva) {
  // Trava total só no fim de verdade: sobram menos de US$ 0,25, que não pagam
  // nada útil. Recusa com mais folga é de uma chamada grande ou de rodadas ao
  // mesmo tempo, e não é o teto.
  if (teto() - ler().usd < 0.25) { semVerbaNoTeto = teto(); try { require('./trava').ativa(); } catch {} }
  return erroTeto(reserva);
}

function situacao() {
  const l = ler();
  const reservado = reservadoEmLotes();
  return {
    usd: +l.usd.toFixed(6), teto: teto(), restante: +Math.max(0, teto() - l.usd).toFixed(6),
    em_andamento: +emAndamento.toFixed(6), reservado_lotes: +reservado.toFixed(6), sem_verba: semVerba(),
    chamadas: l.chamadas, entrada: l.entrada, saida: l.saida, leitura: l.leitura, escrita: l.escrita,
    desde: l.desde, por_uso: l.porUso, por_campanha: l.porCampanha
  };
}

const cabecalhosApi = () => ({ 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': VERSAO_API });
const dormir = ms => new Promise(r => setTimeout(r, ms));

function antesDeChamar() {
  if (!process.env.ANTHROPIC_API_KEY) throw erro(503, 'Sem ANTHROPIC_API_KEY: as funções de modelo estão desligadas.');
  const trava = require('./trava');
  if (trava.ativa()) throw trava.erro();
}

/**
 * Única porta de saída para o modelo, uma chamada. `uso` é um rótulo curto
 * para o extrato ("classificacao", "porque", "convite").
 */
async function chamar(params, { uso, campanhaId, timeoutMs = 150000, reservaUsd } = {}) {
  antesDeChamar();
  const reserva = Math.max(piorCaso(params), Number(reservaUsd) || 0);
  if (!cabe(reserva)) throw recusar(reserva);
  emAndamento += reserva;
  try {
    for (let tentativa = 0; ; tentativa++) {
      let r;
      try {
        r = await fetch(API + '/messages', { method: 'POST', headers: cabecalhosApi(), body: JSON.stringify(params), signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
          // Pode ter sido processado e cobrado do outro lado sem a resposta
          // chegar aqui. Na dúvida, cobra o pior caso.
          registrar({ usd: reserva }, { uso: 'sem resposta (pior caso)', campanhaId, modelo: params.model });
          throw erro(504, 'O modelo não respondeu a tempo.');
        }
        throw e;
      }
      if (r.ok) {
        const dados = await r.json();
        const c = dados.usage ? custoDe(dados.model || params.model, dados.usage) : { usd: reserva };
        registrar(c, { uso, campanhaId, modelo: dados.model || params.model });
        try { require('./trava').ativa(); } catch {}
        dados._custo = c;
        return dados;
      }
      const txt = await r.text().catch(() => '');
      if ((r.status === 429 || r.status === 529 || r.status >= 500) && tentativa < 2) { await dormir(esperaRetry() * (tentativa + 1)); continue; }
      throw erro(502, `O modelo respondeu ${r.status}: ${txt.slice(0, 200)}`);
    }
  } finally {
    emAndamento = Math.max(0, emAndamento - reserva);
  }
}

/** Envia um lote. pedidos: [{ custom_id, params }]. A reserva fica gravada. */
async function enviarLote(pedidos, { tipo = 'lote' } = {}) {
  antesDeChamar();
  if (!pedidos.length) throw erro(400, 'Lote vazio.');
  const reserva = pedidos.reduce((s, p) => s + piorCaso(p.params), 0);
  if (!cabe(reserva)) throw recusar(reserva);
  const r = await fetch(API + '/messages/batches', { method: 'POST', headers: cabecalhosApi(), body: JSON.stringify({ requests: pedidos }) });
  if (!r.ok) throw erro(502, `A API de lotes respondeu ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
  const d = await r.json();
  db.prepare("INSERT INTO lotes_ia (id_lote, tipo, itens, reserva_usd, status, enviado_em) VALUES (?, ?, ?, ?, 'enviado', ?)")
    .run(d.id, tipo, pedidos.length, reserva, agora());
  return { id_lote: d.id, itens: pedidos.length, reserva_usd: reserva };
}

/** Confere um lote. Se terminou, registra o custo real e devolve os resultados. */
async function conferirLote(idLote, { uso = 'lote', campanhaId = null } = {}) {
  const linha = db.prepare('SELECT * FROM lotes_ia WHERE id_lote = ?').get(idLote);
  if (!linha) throw erro(404, 'Lote desconhecido.');
  if (linha.status !== 'enviado') return { pronto: true, ja_conferido: true, resultados: [] };
  antesDeChamar();
  const s = await fetch(`${API}/messages/batches/${encodeURIComponent(idLote)}`, { headers: cabecalhosApi() });
  if (!s.ok) throw erro(502, `A API de lotes respondeu ${s.status}.`);
  const st = await s.json();
  if (st.processing_status !== 'ended') return { pronto: false, status: st.processing_status };
  const rr = await fetch(st.results_url, { headers: cabecalhosApi() });
  if (!rr.ok) throw erro(502, `Os resultados do lote vieram com ${rr.status}.`);
  const resultados = [];
  let total = { usd: 0, entrada: 0, saida: 0, leitura: 0, escrita: 0 };
  for (const l of (await rr.text()).split('\n').filter(Boolean)) {
    let item;
    try { item = JSON.parse(l); } catch { continue; }
    const res = item.result || {};
    if (res.type === 'succeeded') {
      const c = custoDe(res.message.model, res.message.usage, true);
      for (const k of Object.keys(total)) total[k] += c[k] || 0;
      resultados.push({ custom_id: item.custom_id, ok: true, mensagem: res.message });
    } else {
      resultados.push({ custom_id: item.custom_id, ok: false, erro: res.type + (res.error ? ': ' + JSON.stringify(res.error).slice(0, 160) : '') });
    }
  }
  // O lote sai do "reservado" e o custo real entra no livro no mesmo passo.
  db.prepare("UPDATE lotes_ia SET status = 'concluido', custo_usd = ?, concluido_em = ? WHERE id_lote = ?").run(total.usd, agora(), idLote);
  registrar({ ...total }, { uso, campanhaId, modelo: 'lote' });
  if (resultados.length > 1) { ler().chamadas += resultados.length - 1; estadoGravar('gasto_claude', JSON.stringify(ler())); }
  try { require('./trava').ativa(); } catch {}
  return { pronto: true, resultados, custo_usd: total.usd };
}

// Teste da chave sem gastar: a consulta de modelo não é cobrada. No boot diz
// se a chave funciona e enxerga o modelo, em vez de descobrir no meio de uma rodada.
let estadoChave = { ok: null, motivo: 'ainda não testada', em: null };
async function verificarChave(modelo = 'claude-haiku-5-5') {
  const em = agora();
  const chave = String(process.env.ANTHROPIC_API_KEY || '');
  if (!chave) return (estadoChave = { ok: false, motivo: 'ANTHROPIC_API_KEY não está definida', em });
  if (/^["'\s]|["'\s]$/.test(chave)) return (estadoChave = { ok: false, motivo: 'a chave foi colada com aspas ou espaço em volta', em });
  try {
    const r = await fetch(`${API}/models/${encodeURIComponent(modelo)}`, { headers: cabecalhosApi(), signal: AbortSignal.timeout(15000) });
    if (r.ok) return (estadoChave = { ok: true, motivo: 'chave válida, modelo ' + modelo + ' disponível', em });
    const motivo = r.status === 401 ? 'chave inválida ou revogada' : r.status === 403 ? 'a chave não tem permissão'
      : r.status === 404 ? 'a chave funciona, mas não enxerga o modelo ' + modelo : 'resposta ' + r.status;
    return (estadoChave = { ok: r.status === 404 ? null : false, motivo, em });
  } catch (e) {
    return (estadoChave = { ok: null, motivo: 'não deu para testar agora: ' + String(e.message || e).slice(0, 80), em });
  }
}

module.exports = {
  API, PRECOS, precoDe, custoDe, piorCaso, chamar, enviarLote, conferirLote, situacao, registrar, teto,
  verificarChave, chave: () => estadoChave, semVerba, reservadoEmLotes
};
