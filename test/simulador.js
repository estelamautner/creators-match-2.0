'use strict';
// Simulador da API do Claude para os testes. Nenhum teste chama o modelo de
// verdade (AGENTS.md).
//
// Responde no formato da API (Messages, Batches e consulta de modelo). Reconhece
// o tipo de pedido pela primeira linha do system ("TAREFA: ...") e devolve o
// JSON que aquela tarefa espera. Dá para forçar casos ruins de propósito, para
// provar que as travas pegam: sim.modos.add('numero_fora') e afins.

const ajuda = require('./ajuda');

const sim = {
  chamadas: [], lotes: new Map(), modos: new Set(), atraso: 0, usage: null, falhar: null,
  loteEmAndamento: false, cacheVisto: new Set(), n: 0
};

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function tarefaDe(corpo) {
  const s = Array.isArray(corpo.system) ? corpo.system.map(b => b.text).join('\n') : String(corpo.system || '');
  return (/TAREFA:\s*(\w+)/.exec(s) || [])[1] || 'eco';
}
const textoUsuario = corpo => (corpo.messages || []).map(m => (typeof m.content === 'string' ? m.content : (m.content || []).map(b => b.text || '').join('\n'))).join('\n');
const postsDoMaterial = texto => [...texto.matchAll(/\[post ([^\s|\]]+) \| ([^\]]*)\]([^\n]*)/g)].map(m => ({ id: m[1], data: m[2].trim(), texto: m[3] }));

const TAREFAS = {
  eco: () => ({ ok: true }),

  // Classifica por palavras, post a post, como um modelo coerente faria.
  classificar: (corpo, texto) => {
    const prefiltro = require('../lib/prefiltro');
    const posts = postsDoMaterial(texto);
    const conta = {};
    for (const p of posts) {
      const top = prefiltro.nichosDoTexto(p.texto)[0];
      if (top) (conta[top.nicho] = conta[top.nicho] || []).push(p.id);
    }
    const nichos = Object.entries(conta).sort((a, b) => b[1].length - a[1].length).slice(0, 3)
      .map(([nicho, ids]) => ({ nicho, confianca: Math.min(95, Math.round(40 + 55 * ids.length / Math.max(1, posts.length))), prova: ids.slice(0, 3) }));
    if (sim.modos.has('prova_inventada') && nichos[0]) nichos[0].prova = ['post_que_nao_existe'];
    return { nichos, idioma: 'pt', alertas: [] };
  },

  criterios: (corpo, texto) => {
    const prefiltro = require('../lib/prefiltro');
    const t = semAcento(texto);
    const qtd = /(\d+)\s*(criadores|influenciadores|nomes|perfis)/.exec(t);
    const faixa = /(\d+)\s*mil\s*(a|ate)\s*(\d+)\s*mil/.exec(t);
    return {
      nichos: prefiltro.nichosDoTexto(texto).slice(0, 2).map(n => n.nicho),
      seguidores_min: faixa ? Number(faixa[1]) * 1000 : 1000, seguidores_max: faixa ? Number(faixa[3]) * 1000 : 25000,
      quantidade: qtd ? Number(qtd[1]) : 30, ufs: [], cidades: [], marcas_referencia: [], concorrentes: [], prazo_resposta_dias: 4,
      observacao: 'critérios tirados do texto'
    };
  },

  porque: (corpo, texto) => {
    const ids = postsDoMaterial(texto).map(p => p.id);
    return {
      porque: 'Os posts recentes tratam do tema da campanha com a mesma proposta da marca.',
      citacoes: sim.modos.has('citacao_falsa') ? ['post_que_nao_existe'] : ids.slice(0, 2)
    };
  },

  convite: (corpo, texto) => {
    const ids = postsDoMaterial(texto).map(p => p.id);
    const nome = (/Primeiro nome: ([^\n]+)/.exec(texto) || [])[1] || '';
    let abertura = `Oi${nome ? ', ' + nome.trim() : ''}, tudo bem? Acompanhei o seu post mais recente e a proposta dele conversa direto com a campanha que estou montando:`;
    if (sim.modos.has('numero_fora')) abertura += ' o cachê é de R$ 500.';
    if (sim.modos.has('concorrente')) abertura += ' Bem diferente do que a Fast Moda Já faz.';
    if (sim.modos.has('travessao')) abertura = abertura.replace(', tudo bem?', ' \u2014 tudo bem?');
    if (sim.modos.has('escolhido')) abertura += ' A marca já escolheu você.';
    return {
      abertura, fechamento: 'Faz sentido para você participar?', assunto: 'Convite para uma campanha de moda',
      base: 'Abri pelo post mais recente, que é do tema da campanha.',
      citacoes: sim.modos.has('citacao_falsa') ? ['post_que_nao_existe'] : ids.slice(0, 1)
    };
  },

  revisao: (corpo, texto) => {
    const a = (/ABERTURA:\n([\s\S]*?)\nFECHAMENTO:/.exec(texto) || [])[1] || '';
    const f = (/FECHAMENTO:\n([\s\S]*?)\n(ASSUNTO:|$)/.exec(texto) || [])[1] || '';
    return { abertura: sim.modos.has('revisao_curta') ? a.slice(0, 10) : a, fechamento: f, assunto: (/ASSUNTO:\n([^\n]*)/.exec(texto) || [])[1] || '', problemas: [] };
  }
};

function mensagem(corpo) {
  sim.n++;
  const tarefa = tarefaDe(corpo);
  const saida = (TAREFAS[tarefa] || TAREFAS.eco)(corpo, textoUsuario(corpo));
  const sistema = JSON.stringify(corpo.system || '');
  const tokSistema = Math.ceil(sistema.length / 4);
  const visto = sim.cacheVisto.has(sistema);
  sim.cacheVisto.add(sistema);
  const comCache = sistema.includes('cache_control');
  const usage = sim.usage || {
    input_tokens: Math.ceil(JSON.stringify(corpo.messages || []).length / 4) + (comCache ? 0 : tokSistema),
    output_tokens: Math.ceil(JSON.stringify(saida).length / 3),
    cache_read_input_tokens: comCache && visto ? tokSistema : 0,
    cache_creation_input_tokens: comCache && !visto ? tokSistema : 0
  };
  return { id: 'msg_sim_' + sim.n, type: 'message', role: 'assistant', model: corpo.model, stop_reason: sim.modos.has('recusa') ? 'refusal' : 'end_turn',
    content: [{ type: 'text', text: JSON.stringify(saida) }], usage, _tarefa: tarefa };
}

async function tratar(url, opcoes) {
  if (url.hostname !== 'api.anthropic.com') throw new Error('simulador: host desconhecido ' + url.hostname);
  if (sim.atraso) {
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, sim.atraso);
      if (opcoes.signal) opcoes.signal.addEventListener('abort', () => { clearTimeout(t); reject(opcoes.signal.reason); });
    });
  }
  const metodo = (opcoes.method || 'GET').toUpperCase();
  const corpo = opcoes.body ? JSON.parse(opcoes.body) : null;
  if (url.pathname.startsWith('/v1/models/')) return json(200, { id: decodeURIComponent(url.pathname.split('/').pop()), type: 'model' });
  if (url.pathname === '/v1/messages' && metodo === 'POST') {
    if (sim.falhar && sim.falhar.vezes > 0) { sim.falhar.vezes--; return json(sim.falhar.status, { type: 'error', error: { type: 'overloaded_error', message: 'simulado' } }); }
    sim.chamadas.push(corpo);
    return json(200, mensagem(corpo));
  }
  if (url.pathname === '/v1/messages/batches' && metodo === 'POST') {
    const id = 'msgbatch_sim_' + (++sim.n);
    sim.lotes.set(id, corpo.requests);
    return json(200, { id, type: 'message_batch', processing_status: 'in_progress' });
  }
  const m = /^\/v1\/messages\/batches\/([^/]+)(\/results)?$/.exec(url.pathname);
  if (m) {
    const pedidos = sim.lotes.get(decodeURIComponent(m[1]));
    if (!pedidos) return json(404, { type: 'error', error: { type: 'not_found_error' } });
    if (!m[2]) return json(200, { id: m[1], processing_status: sim.loteEmAndamento ? 'in_progress' : 'ended', results_url: `https://api.anthropic.com/v1/messages/batches/${m[1]}/results` });
    const linhas = pedidos.map(p => JSON.stringify(sim.modos.has('lote_erro')
      ? { custom_id: p.custom_id, result: { type: 'errored', error: { type: 'invalid_request' } } }
      : { custom_id: p.custom_id, result: { type: 'succeeded', message: mensagem(p.params) } }));
    return new Response(linhas.join('\n'), { status: 200, headers: { 'content-type': 'application/x-jsonl' } });
  }
  return json(404, { type: 'error', error: { type: 'not_found_error' } });
}

function instalar() { ajuda.instalarRede(tratar); return sim; }
function zerar() { sim.chamadas = []; sim.modos.clear(); sim.atraso = 0; sim.usage = null; sim.falhar = null; sim.loteEmAndamento = false; }

module.exports = { instalar, zerar, sim };
