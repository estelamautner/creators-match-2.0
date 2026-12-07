'use strict';
// Painel do Creator Match. Sem framework e sem script inline: os cliques são
// tratados por delegação, a partir de atributos data-acao, e os formulários
// por data-form (a política de conteúdo do servidor bloqueia onclick escrito
// no HTML e também atributo style, por isso as barras recebem a largura pelo
// JavaScript depois de cada tela, em aplicarBarras).
//
// Todo texto que vem do banco passa por esc(): bio, legenda e nome são texto
// de terceiro e podem trazer HTML.

const estado = { usuario: null, taxonomia: null, gestores: null, orcamento: null, timer: null, lembrete: null };
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => (n === null || n === undefined || n === '' ? '?' : Number(n).toLocaleString('pt-BR'));
const usd = n => 'US$ ' + Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = n => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (a, b) => (b ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : 0);
const NIVEL = { vendedor: 1, gestor: 2, admin: 3 };
const papelMin = minimo => (NIVEL[estado.usuario && estado.usuario.papel] || 0) >= (NIVEL[minimo] || 0);

function quando(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  if (isNaN(d)) return esc(iso);
  return iso.length === 10 ? d.toLocaleDateString('pt-BR') : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

async function api(metodo, caminho, corpo) {
  const r = await fetch(caminho, {
    method: metodo,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo)
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/api/login') { estado.usuario = null; telaEntrar(); throw new Error(dados.erro || 'Sessão expirada.'); }
  if (r.status === 423) atualizarOrcamento();
  if (!r.ok) { const e = new Error(dados.erro || 'Erro ' + r.status); e.dados = dados; e.status = r.status; throw e; }
  return dados;
}

function toast(msg, erro) {
  const t = document.createElement('div');
  t.className = 'toast' + (erro ? ' erro' : '');
  t.textContent = msg;
  const pilha = $('#toasts');
  // Muitos cliques seguidos empilhavam avisos por cima da tela: ficam só os três mais novos.
  while (pilha.children.length >= 3) pilha.firstElementChild.remove();
  pilha.appendChild(t);
  setTimeout(() => t.remove(), erro ? 7000 : 4500);
}

/** Erro de API vira aviso; a lista de problemas, quando vem, aparece inteira. */
function falhou(e) {
  const probs = e && e.dados && e.dados.problemas;
  toast(probs && probs.length ? probs.join(' ') : (e && e.message) || String(e), true);
}

/** O atributo style é bloqueado pela política de conteúdo; a largura entra pelo DOM. */
function aplicarBarras(raiz = document) {
  for (const el of raiz.querySelectorAll('[data-pct]')) el.style.width = Math.max(0, Math.min(100, Number(el.dataset.pct) || 0)) + '%';
}

const barra = p => `<div class="barra"><i data-pct="${Number(p) || 0}"></i></div>`;

function pintar(html) {
  $('#conteudo').innerHTML = html;
  aplicarBarras($('#conteudo'));
}

// ───────────────────────────────────── janela (diálogo)

let fecharJanelaCb = null;
function janela(html, aoFechar) {
  fecharJanela();
  const f = document.createElement('div');
  f.className = 'fundo';
  f.id = 'fundo';
  f.innerHTML = `<div class="janela" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(f);
  fecharJanelaCb = aoFechar || null;
  aplicarBarras(f);
  const primeiro = f.querySelector('input, select, textarea');
  if (primeiro) primeiro.focus();
}
function fecharJanela() {
  const f = $('#fundo');
  if (f) f.remove();
  if (fecharJanelaCb) { const cb = fecharJanelaCb; fecharJanelaCb = null; cb(); }
}

let confirmarOk = null;
/** Confirmação simples, devolvendo promessa. */
function confirmar(titulo, texto, rotuloOk = 'Confirmar', perigo = false) {
  return new Promise(resolve => {
    let respondeu = false;
    janela(`<h2>${esc(titulo)}</h2><div>${texto}</div>
      <div class="linha"><button class="${perigo ? 'perigo' : 'primario'}" data-acao="janela-ok">${esc(rotuloOk)}</button>
      <button class="fantasma" data-acao="janela-fechar">Cancelar</button></div>`, () => { if (!respondeu) resolve(false); });
    confirmarOk = () => { respondeu = true; fecharJanela(); resolve(true); };
  });
}

// ───────────────────────────────────── entrada e topo

async function telaEntrar() {
  pararTimer();
  $('#nav').hidden = true; $('#nav-celular').hidden = true; $('#topo-usuario').innerHTML = ''; $('#faixa-trava').hidden = true;
  let precisa = false;
  try { precisa = (await api('GET', '/api/instalacao')).precisa; } catch { precisa = false; }
  if (precisa) {
    $('#conteudo').innerHTML = `
    <form class="cartao entrar" data-form="instalacao">
      <h1>Primeira instalação</h1><p class="fraco">Ainda não há nenhum usuário. Crie o primeiro admin com o código de instalação que está no log do servidor (no Railway: Deployments, View logs).</p>
      <div class="campo"><label for="codigo">Código de instalação</label><input id="codigo" name="codigo" autocomplete="off" required></div>
      <div class="campo"><label for="nome">Seu nome</label><input id="nome" name="nome" required></div>
      <div class="campo"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required></div>
      <div class="campo"><label for="senha">Senha (10 caracteres ou mais)</label><input id="senha" name="senha" type="password" minlength="10" autocomplete="new-password" required></div>
      <div class="campo"><label for="assinatura">Assinatura dos convites</label><input id="assinatura" name="assinatura" placeholder="Nome, cargo, agência"></div>
      <button class="primario" type="submit">Criar o admin e entrar</button>
    </form>`;
    return;
  }
  $('#conteudo').innerHTML = `
    <form class="cartao entrar" data-form="entrar">
      <h1>Entrar</h1><p class="fraco">Use o e-mail e a senha que o admin criou para você.</p>
      <div class="campo"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required></div>
      <div class="campo"><label for="senha">Senha</label><input id="senha" name="senha" type="password" autocomplete="current-password" required></div>
      <button class="primario" type="submit">Entrar</button>
    </form>`;
}

function montarTopo() {
  $('#nav').hidden = false; $('#nav-celular').hidden = false;
  for (const a of document.querySelectorAll('[data-papel]')) a.hidden = !papelMin(a.dataset.papel);
  const u = estado.usuario;
  $('#topo-usuario').innerHTML = `<span class="chip" id="gasto-topo" title="Gasto com o Claude contra o teto"></span>
    <a href="#/conta" title="Minha conta e assinatura">${esc(u.nome)}</a><span class="chip some-celular">${esc(u.papel)}</span>
    <button class="fantasma" data-acao="sair">Sair</button>`;
  atualizarOrcamento();
}

async function atualizarOrcamento() {
  try {
    const o = await api('GET', '/api/orcamento');
    estado.orcamento = o;
    const g = $('#gasto-topo');
    const travada = o.trava && o.trava.ativa;
    if (g) {
      g.innerHTML = `<span class="some-celular">Claude </span>${usd(o.usd)}<span class="some-celular"> de ${usd(o.teto)}</span>`;
      g.className = 'chip ' + (travada ? 'rd' : o.usd >= o.teto * 0.8 ? 'am' : '');
    }
    const f = $('#faixa-trava');
    if (travada) {
      f.hidden = false;
      f.textContent = `TRAVA TOTAL: o gasto com o Claude chegou a ${usd(o.trava.usd != null ? o.trava.usd : o.usd)} de ${usd(o.trava.teto || o.teto)}. `
        + 'Nada mais é lido, classificado nem gerado. Ver, decidir, abrir convites já escritos e exportar continuam. '
        + 'Para destravar, aumente TETO_GASTO_USD nas variáveis do serviço para mais que o teto atual.';
    } else f.hidden = true;
  } catch { /* o topo não pode derrubar a tela */ }
}

// ───────────────────────────────────── rotas por hash

function pararTimer() { if (estado.timer) { clearInterval(estado.timer); estado.timer = null; } }

async function rota() {
  if (!estado.usuario) return;
  pararTimer();
  fecharJanela();
  const h = (location.hash || '#/campanhas').slice(2).split('?')[0];
  const partes = h.split('/');
  const p0 = partes[0] || 'campanhas';
  const secao = { campanha: 'campanhas', criador: 'base' }[p0] || p0;
  for (const a of document.querySelectorAll('[data-rota]')) a.classList.toggle('ativo', a.dataset.rota === secao);
  atualizarOrcamento();
  try {
    if (p0 === 'campanhas') await telaCampanhas();
    else if (p0 === 'campanha') await telaCampanha(Number(partes[1]), partes[2] || 'lista', Number(partes[3]) || null);
    else if (p0 === 'base') await telaBase(new URLSearchParams(partes.slice(1).join('/')));
    else if (p0 === 'criador') await telaCriador(Number(partes[1]));
    else if (p0 === 'impacto') await telaImpacto(partes[1] || '');
    else if (p0 === 'usuarios') await telaUsuarios();
    else if (p0 === 'conta') await telaConta();
    else pintar('<div class="cartao vazio">Página não encontrada. <a href="#/campanhas">Voltar para as campanhas</a>.</div>');
  } catch (e) {
    pintar(`<div class="cartao bloqueio">${esc(e.message)}</div><p><a href="#/campanhas">Voltar para as campanhas</a></p>`);
  }
}
window.addEventListener('hashchange', rota);

/** Redesenha a tela atual sem perder a rolagem. */
async function redesenhar() {
  const y = window.scrollY;
  await rota();
  window.scrollTo(0, y);
}

async function taxonomia() {
  if (!estado.taxonomia) estado.taxonomia = (await api('GET', '/api/taxonomia')).nichos;
  return estado.taxonomia;
}
const nomeNicho = id => { const n = (estado.taxonomia || []).find(x => x.id === id); return n ? n.nome : id; };

async function gestores() {
  if (!estado.gestores) estado.gestores = (await api('GET', '/api/usuarios')).usuarios.filter(u => u.ativo && u.papel !== 'vendedor');
  return estado.gestores;
}

/**
 * Acompanha uma rodada em segundo plano: consulta /api/rodada a cada segundo,
 * desenha a barra no elemento #rodada e chama aoTerminar quando para.
 */
function acompanhar(chave, aoTerminar) {
  pararTimer();
  const passo = async () => {
    let s;
    try { s = await api('GET', '/api/rodada?chave=' + encodeURIComponent(chave)); } catch { return; }
    const el = $('#rodada');
    if (s.rodando) {
      const p = s.progresso || {};
      if (el) {
        el.hidden = false;
        el.innerHTML = `<b>${esc(p.etapa || 'trabalhando')}</b>${p.total ? ` · ${num(p.feitos || 0)} de ${num(p.total)}` : ''}${barra(p.total ? pct(p.feitos || 0, p.total) : 15)}`;
        aplicarBarras(el);
      }
      return;
    }
    pararTimer();
    if (s.erro) toast('A rodada parou: ' + s.erro, true);
    aoTerminar(s);
  };
  estado.timer = setInterval(passo, 1000);
  passo();
}

const ACOES = {};
const FORMS = {};

// ───────────────────────────────────── campanhas

const STATUS_CAMPANHA = { rascunho: 'Rascunho', buscando: 'Buscando', em_aprovacao: 'Em aprovação', convidando: 'Convidando', concluida: 'Concluída', encerrada: 'Encerrada' };
const corStatus = s => ({ buscando: 'ac', em_aprovacao: 'am', convidando: 'ac', concluida: 'ok' }[s] || '');
const abaDoPasso = p => ({ bot: 'bot', criterios: 'briefing', bloco: 'briefing', buscar: 'lista', aguardar: 'lista', aprovar: 'lista', repor: 'lista',
  preparar: 'convites', enviar: 'convites', pausado: 'convites', aguardar_respostas: 'convites', fechar: 'valor', nenhum: 'valor' }[p] || 'lista');

async function telaCampanhas() {
  const [{ campanhas }, escRes] = await Promise.all([
    api('GET', '/api/campanhas'),
    papelMin('gestor') ? api('GET', '/api/escalados') : Promise.resolve({ itens: [] })
  ]);
  const escalados = escRes.itens;
  pintar(`
    <div class="cabeca"><h1>Campanhas</h1>
      ${papelMin('gestor') ? '<button data-acao="campanha-exemplo">Campanha de exemplo</button>' : ''}</div>
    <form class="cartao" data-form="nova-campanha" aria-labelledby="novo-briefing">
      <h2 id="novo-briefing">Briefing da campanha</h2>
      <div class="duas">
        <label class="campo">Marca<input name="marca" required maxlength="120"></label>
        <label class="campo">Nome da campanha<input name="titulo" maxlength="160" placeholder="Ex. Lançamento de outono"></label>
      </div>
      <label class="campo">O que a campanha precisa?
        <textarea name="briefing" rows="5" placeholder="Descreva o objetivo, os nichos, as redes, as cidades, a meta de aceites e o produto ou experiência oferecida."></textarea>
      </label>
      <button class="primario" type="submit">Salvar rascunho e revisar critérios</button>
    </form>
    ${escalados.length ? `<div class="cartao"><h2>Escalados para você (${escalados.length})</h2>
      ${escalados.map(i => `<div class="item"><div class="item-topo"><span><b>@${esc(i.handle)}</b> ${esc(i.nome)} · ${esc(i.marca)} ${esc(i.titulo)}</span>
        <a class="botao pequeno" href="#/campanha/${i.campanha_id}/lista">Decidir</a></div>
        <p class="fraco">De ${esc(i.de || '?')} em ${quando(i.decidido_em)}: ${esc(i.motivo)}</p></div>`).join('')}</div>` : ''}
    ${campanhas.length ? `<h2>Suas campanhas</h2><div class="grade">${campanhas.map(cartaoCampanha).join('')}</div>` : ''}`);
}

function cartaoCampanha(c) {
  const l = c.contagens.lista, cv = c.contagens.convites;
  const aprov = l.aprovado || 0, aceitos = cv.aceitou || 0;
  return `<div class="cartao">
    <div class="item-topo"><span class="item-nome">${esc(c.marca)}</span><span class="chip ${corStatus(c.status)}">${esc(STATUS_CAMPANHA[c.status] || c.status)}</span></div>
    <p class="fraco">${esc(c.titulo || 'Sem título')}</p>
    <p><small>Meta ${num(c.meta)} · ${c.contagens.bot ? '' : num(aprov) + ' aprovado(s) · '}${num(aceitos)} aceite(s)</small></p>
    ${barra(pct(aceitos, c.meta))}
    <p></p><a class="botao ${c.proximo.passo === 'nenhum' ? '' : 'primario'}" href="#/campanha/${c.id}/${abaDoPasso(c.proximo.passo)}">${esc(c.proximo.texto)}</a>
  </div>`;
}

FORMS['nova-campanha'] = async f => {
  const r = await api('POST', '/api/campanhas', { marca: f.marca.value, titulo: f.titulo.value, briefing: f.briefing.value });
  location.hash = `#/campanha/${r.id}/briefing`;
};

ACOES['campanha-exemplo'] = async () => {
  const r = await api('POST', '/api/campanha/exemplo', {});
  if (r.id) { toast('Campanha de exemplo criada.'); location.hash = `#/campanha/${r.id}/lista`; return; }
  toast('A campanha de exemplo já existe, ou a semente fictícia ainda não está na base.');
};

// ───────────────────────────────────── campanha

async function telaCampanha(id, aba, conviteId) {
  const { campanha: c, eventos } = await api('GET', '/api/campanha?id=' + id);
  await taxonomia();
  const abas = c.contagens.bot ? [['bot','Convites e acompanhamento'], ['briefing','Briefing'], ['valor','Valor']] : [['briefing', 'Briefing'], ['bot','Bot de campanha'], ['match', 'Match'], ['lista', 'Lista'], ['convites', 'Convites'], ['valor', 'Valor']];
  const cab = `<div class="cabeca"><div><p class="fraco"><a href="#/campanhas">Campanhas</a></p>
      <h1>${esc(c.marca)}</h1><p class="fraco">${esc(c.titulo)}</p></div>
      <div class="linha"><span class="chip ${corStatus(c.status)}">${esc(STATUS_CAMPANHA[c.status] || c.status)}</span>
      <span class="chip ac">Próximo: ${esc(c.proximo.texto)}</span></div></div>
    <nav class="linha abas">${abas.map(([k, r]) => `<a class="botao pequeno ${k === aba ? 'primario' : ''}" href="#/campanha/${id}/${k}">${r}</a>`).join('')}</nav>`;
  if (aba === 'bot' || (c.contagens.bot && !['briefing','valor'].includes(aba))) return abaBot(c, cab);
  if (aba === 'briefing') return pintar(cab + abaBriefing(c));
  if (aba === 'lista') return abaLista(c, cab);
  if (aba === 'match') return abaMatch(c, cab, new URLSearchParams(location.hash.split('?')[1] || ''));
  if (aba === 'convites') return abaConvites(c, cab, conviteId);
  if (aba === 'valor') return pintar(cab + abaValor(c, eventos));
  pintar(cab + '<div class="cartao vazio">Aba desconhecida.</div>');
}

const lst = v => (v || []).join(', ');

function abaBriefing(c) {
  const k = c.criterios || {};
  const nichos = new Set(k.nichos || []);
  return `<form data-form="briefing" data-id="${c.id}">
  <div class="grade-2">
    <div class="cartao"><h2>Briefing</h2>
      <div class="duas"><div class="campo"><label>Marca</label><input name="marca" value="${esc(c.marca)}" required></div>
      <div class="campo"><label>Título</label><input name="titulo" value="${esc(c.titulo)}"></div></div>
      <label class="campo">Texto do briefing<textarea name="briefing">${esc(c.briefing)}</textarea></label>
      <button type="button" data-acao="sugerir-criterios">Sugerir critérios a partir do texto</button>
      <div id="sugestao"></div>
      <h2 class="espaco">Bloco fixo do convite</h2>
      <div class="aviso">Confira cada valor: cachê, entregáveis, datas e prazo saem exatamente como estão aqui, em todos os convites. O modelo não escreve nem repete números.</div>
      <div class="campo"><textarea name="bloco" placeholder="Entregáveis, cachê, datas, exclusividade, prazo de resposta">${esc(c.bloco)}</textarea></div>
    </div>
    <div class="cartao"><h2>Critérios</h2>
      <div class="campo"><label>Nichos</label><div class="linha">${estado.taxonomia.map(n => `<label class="chip ${nichos.has(n.id) ? 'ac' : ''}"><input type="checkbox" name="nichos" value="${esc(n.id)}" ${nichos.has(n.id) ? 'checked' : ''} class="marcador"> ${esc(n.nome)}</label>`).join('')}</div></div>
      <div class="duas"><div class="campo"><label>Seguidores, mínimo</label><input name="seguidores_min" type="number" min="0" value="${esc(k.seguidores_min ?? 0)}"></div>
      <div class="campo"><label>Seguidores, máximo</label><input name="seguidores_max" type="number" min="0" value="${esc(k.seguidores_max ?? 30000)}"></div></div>
      <div class="duas"><div class="campo"><label>Quantidade (meta de aceites)</label><input name="quantidade" type="number" min="1" max="500" value="${esc(k.quantidade ?? 30)}"></div>
      <div class="campo"><label>Prazo de resposta (dias)</label><input name="prazo_resposta_dias" type="number" min="1" max="30" value="${esc(k.prazo_resposta_dias ?? 4)}"></div></div>
      <div class="duas"><div class="campo"><label>UFs (siglas, separadas por vírgula)</label><input name="ufs" value="${esc(lst(k.ufs))}" placeholder="SP, RJ"></div>
      <div class="campo"><label>Cidades</label><input name="cidades" value="${esc(lst(k.cidades))}"></div></div>
      <div class="campo"><label>Marcas de referência (quem já postou sobre elas sobe na nota)</label><input name="marcas_referencia" value="${esc(lst(k.marcas_referencia))}"></div>
      <div class="campo"><label>Concorrentes (o convite não pode citar)</label><input name="concorrentes" value="${esc(lst(k.concorrentes))}"></div>
      <div class="campo"><label>Excluir estes perfis (@, separados por vírgula)</label><input name="exclusoes" value="${esc(lst(k.exclusoes))}"></div>
    </div>
  </div>
  <div class="cartao linha"><button class="primario" type="submit">Salvar rascunho</button>
    ${c.contagens.bot ? '' : '<button type="button" data-acao="salvar-e-buscar">Salvar e buscar nomes</button>'}
    <span class="fraco">Nada da sugestão vale até você salvar.</span></div>
  </form>`;
}

function lerBriefing(f) {
  return {
    marca: f.marca.value, titulo: f.titulo.value, briefing: f.briefing.value, bloco: f.bloco.value,
    criterios: {
      nichos: [...f.querySelectorAll('input[name="nichos"]:checked')].map(i => i.value),
      seguidores_min: f.seguidores_min.value, seguidores_max: f.seguidores_max.value, quantidade: f.quantidade.value,
      prazo_resposta_dias: f.prazo_resposta_dias.value, ufs: f.ufs.value, cidades: f.cidades.value,
      marcas_referencia: f.marcas_referencia.value, concorrentes: f.concorrentes.value, exclusoes: f.exclusoes.value
    }
  };
}

async function salvarBriefing(f) {
  await api('PATCH', '/api/campanha?id=' + f.dataset.id, lerBriefing(f));
  toast('Rascunho salvo.');
}

FORMS.briefing = async f => { await salvarBriefing(f); await redesenhar(); };

ACOES['salvar-e-buscar'] = async b => {
  const f = b.closest('form');
  await salvarBriefing(f);
  await api('POST', '/api/campanha/buscar', { id: Number(f.dataset.id) });
  location.hash = `#/campanha/${f.dataset.id}/lista`;
};

let sugestaoAtual = null;
ACOES['sugerir-criterios'] = async b => {
  const f = b.closest('form');
  const r = await api('POST', '/api/campanha/criterios-do-texto', { id: Number(f.dataset.id), texto: f.briefing.value });
  sugestaoAtual = r.sugestao;
  const s = r.sugestao || {};
  const extra = [
    s.ufs && s.ufs.length ? 'UFs ' + s.ufs.join(', ') : '', s.cidades && s.cidades.length ? 'cidades ' + s.cidades.join(', ') : '',
    s.marcas_referencia && s.marcas_referencia.length ? 'referência ' + s.marcas_referencia.join(', ') : '',
    s.concorrentes && s.concorrentes.length ? 'concorrentes ' + s.concorrentes.join(', ') : ''
  ].filter(Boolean);
  $('#sugestao').innerHTML = `<div class="cartao"><h3>Sugestão (${r.origem === 'modelo' ? 'pelo Claude' : 'pelas palavras, sem modelo'})</h3>
    ${r.observacao ? `<div class="aviso">${esc(r.observacao)}</div>` : ''}
    ${(r.problemas || []).map(p => `<div class="bloqueio">${esc(p)}</div>`).join('')}
    <p><small>Nichos: ${esc((s.nichos || []).map(nomeNicho).join(', ') || 'nenhum')} · seguidores ${num(s.seguidores_min)} a ${num(s.seguidores_max)} · quantidade ${num(s.quantidade)} · prazo ${num(s.prazo_resposta_dias)} dias${extra.length ? ' · ' + esc(extra.join(' · ')) : ''}</small></p>
    <button type="button" data-acao="usar-sugestao">Copiar para o formulário</button> <span class="fraco">Confira cada valor antes de salvar.</span></div>`;
};

ACOES['usar-sugestao'] = b => {
  const f = b.closest('form'); const s = sugestaoAtual || {};
  for (const i of f.querySelectorAll('input[name="nichos"]')) { i.checked = (s.nichos || []).includes(i.value); i.closest('label').classList.toggle('ac', i.checked); }
  for (const k of ['seguidores_min', 'seguidores_max', 'quantidade', 'prazo_resposta_dias']) if (s[k] !== undefined) f[k].value = s[k];
  for (const k of ['ufs', 'cidades', 'marcas_referencia', 'concorrentes']) if (s[k]) f[k].value = s[k].join(', ');
  toast('Sugestão copiada para o formulário. Confira e salve.');
};

// ───────────────────────────────────── lista

const DECISAO = { pendente: ['A decidir', 'am'], aprovado: ['Aprovado', 'ok'], corrigido: ['Corrigido', 'rd'], escalado: ['Escalado', 'ac'], descartado: ['Descartado', ''] };
const aberto = i => i.decisao === 'pendente' || i.decisao === 'escalado';

async function abaLista(c, cab) {
  const [{ itens, resumo }, { eventos }, rod] = await Promise.all([
    api('GET', '/api/campanha/lista?id=' + c.id),
    api('GET', '/api/campanha/historico?id=' + c.id),
    api('GET', '/api/rodada?chave=busca:' + c.id)
  ]);
  const r = resumo || {};
  const ativos = itens.filter(i => i.frescor !== 'mudou');
  const barrados = itens.filter(i => i.frescor === 'mudou');
  const abertos = ativos.filter(aberto);
  const decididos = ativos.filter(i => !aberto(i));
  const aprovados = ativos.filter(i => i.decisao === 'aprovado').length;
  const temCriterios = c.criterios && c.criterios.nichos && c.criterios.nichos.length;

  let topo = '<div class="cartao" id="rodada" hidden></div>';
  if (!itens.length && !rod.rodando) {
    topo += `<div class="cartao vazio">${temCriterios
      ? `Ainda não há lista.<p></p><button class="primario" data-acao="buscar" data-id="${c.id}">Buscar nomes</button>`
      : `Defina os critérios no Briefing antes de buscar.<p></p><a class="botao" href="#/campanha/${c.id}/briefing">Ir para o Briefing</a>`}</div>`;
  }
  if (r.pedidos) {
    const falta = r.servem < r.pedidos;
    topo += `<div class="cartao"><div class="item-topo"><h2>${num(r.servem)} de ${num(r.pedidos)} servem${r.rodada > 1 ? ` (rodada ${num(r.rodada)})` : ''}</h2>
        <span class="chip ok">${num(aprovados)} aprovado(s) no total</span></div>
      ${falta ? `<p>A lista é honesta: com estes critérios, só ${num(r.servem)} nome(s) servem. Nenhum nome fraco foi usado para completar.</p>` : ''}
      ${r.barrados_frescor ? `<div class="aviso">${num(r.barrados_frescor)} nome(s) com nota alta foram barrados porque mudaram de assunto. Eles estão no fim da página, com o motivo.</div>` : ''}
      ${(r.afrouxamentos || []).length ? `<h3 class="espaco">O que afrouxar para achar mais nomes</h3>${r.afrouxamentos.map(a => `<div class="item-topo afrouxar"><span>${esc(a.rotulo)} <span class="chip ac">+${num(a.extra)} candidato(s)</span></span>
        <button class="pequeno" data-acao="afrouxar" data-id="${c.id}" data-afrouxamento="${esc(a.id)}">Aplicar</button></div>`).join('')}` : ''}
      <div class="linha espaco"><button data-acao="mais-nomes" data-id="${c.id}">Pedir mais nomes</button>
      ${c.contagens.aprovados_sem_convite ? `<button class="primario" data-acao="preparar-convites" data-id="${c.id}" data-ir="1">Preparar ${num(c.contagens.aprovados_sem_convite)} convite(s)</button>` : ''}
      ${aprovados ? `<a class="botao" href="#/campanha/${c.id}/convites">Ir para os convites</a>` : ''}</div></div>`;
  }

  pintar(cab + topo
    + (abertos.length ? `<h2>A decidir (${abertos.length})</h2>` + abertos.map(i => itemLista(i)).join('') : '')
    + (decididos.length ? `<h2>Decididos (${decididos.length})</h2>` + decididos.map(i => itemLista(i)).join('') : '')
    + (barrados.length ? `<h2>Barrados pelo frescor (${barrados.length})</h2><p class="fraco">Tinham nota alta pela classificação antiga, mas os posts mais novos são de outro assunto. Só entram com motivo escrito.</p>` + barrados.map(i => itemLista(i)).join('') : '')
    + `<details class="cartao"><summary><b>Histórico de decisões (${eventos.length})</b></summary>
      ${eventos.map(e => `<p><small>${quando(e.criado_em)} · ${esc(e.usuario_nome || 'sistema')}</small><br>${esc(e.texto)}</p>`).join('') || '<p class="fraco">Nenhuma decisão ainda.</p>'}</details>`);

  if (rod.rodando) acompanhar('busca:' + c.id, s => {
    const j = s.resultado;
    if (j && j.juntar) {
      toast(`${j.juntados} juntado(s) à lista` + (j.barrados_frescor ? `, ${j.barrados_frescor} barrado(s) por mudança de assunto` : '')
        + (j.recusados.length ? `, ${j.recusados.length} recusado(s): ` + j.recusados.map(x => '@' + x.handle + ' (' + x.motivo + ')').join(', ') : '') + '.');
    }
    redesenhar();
  });
}

function itemLista(i) {
  const comp = i.componentes || {};
  const [rot, cor] = DECISAO[i.decisao] || [i.decisao, ''];
  const barrado = i.frescor === 'mudou';
  const posts = (i.posts_citados || []).map(p => `<div class="post">${quando(p.publicado_em)}${p.publi ? ' · <span class="chip am">publi</span>' : ''} · ${esc(p.legenda)}</div>`).join('');
  const nichos = (i.nichos || []).map(n => `<span class="chip ${n.confianca >= 60 ? 'ac' : 'am'}" title="origem: ${esc(n.origem)}">${esc(n.nome)} ${num(n.confianca)}${n.confianca < 60 ? ' · a conferir' : ''}</span>`).join(' ');
  return `<div class="item ${aberto(i) ? '' : 'decidido'}">
    <div class="item-topo"><span><span class="item-nome">${esc(i.nome)}</span> <a href="#/criador/${i.criador_id}">@${esc(i.handle)}</a>
      ${i.origem_criador === 'semente' ? '<span class="chip">fictício</span>' : ''}</span>
      <span class="linha"><span class="chip ${cor}">${esc(rot)}</span><b class="nota" title="compatibilidade com a campanha">${num(Math.round(i.nota))}%</b></span></div>
    <p class="fraco">${esc(i.cidade)}${i.uf ? '/' + esc(i.uf) : ''} · ${num(i.seguidores)} seguidores · engajamento ${num(i.engajamento_pct)}%
      · classificado em ${i.classificado_em ? quando(i.classificado_em.slice(0, 10)) : '?'}</p>
    <div class="linha">${nichos}</div>
    <div class="comps">${['nicho', 'marca', 'engajamento', 'atividade'].map(k => comp[k] !== undefined ? `<div class="comp"><span>${k}</span>${barra(comp[k])}<span>${num(Math.round(comp[k]))}</span></div>` : '').join('')}</div>
    ${i.porque ? `<div class="porque">${esc(i.porque)}${i.porque_origem ? ` <small>(${i.porque_origem === 'modelo' ? 'escrito pelo Claude, citações conferidas' : 'montado pelo código'})</small>` : ''}</div>` : ''}
    ${posts}
    <p><span class="chip ${barrado ? 'rd' : 'ok'}">frescor: ${barrado ? 'mudou de assunto' : 'ok'}</span> <small>${esc(i.frescor_motivo)}</small></p>
    ${i.decisao === 'pendente' && i.motivo ? `<div class="aviso">${esc(i.motivo)}</div>` : ''}
    ${i.decisao !== 'pendente' && (i.motivo || i.decidido_por_nome) ? `<p><small>${esc(i.decidido_por_nome || 'sistema')}${i.decidido_em ? ' em ' + quando(i.decidido_em) : ''}${i.motivo ? ': ' + esc(i.motivo) : ''}${i.escalado_para_nome ? ' · para ' + esc(i.escalado_para_nome) : ''}</small></p>` : ''}
    <div class="linha">
      ${i.decisao !== 'aprovado' ? `<button class="pequeno primario" data-acao="decidir" data-decisao="aprovado" data-item="${i.id}" data-barrado="${barrado ? 1 : 0}">Aprovar</button>` : ''}
      ${i.decisao !== 'corrigido' ? `<button class="pequeno" data-acao="corrigir" data-item="${i.id}" data-handle="${esc(i.handle)}">Corrigir</button>` : ''}
      ${i.decisao !== 'escalado' ? `<button class="pequeno" data-acao="escalar" data-item="${i.id}" data-handle="${esc(i.handle)}">Escalar</button>` : ''}
      ${i.decisao !== 'descartado' ? `<button class="pequeno perigo" data-acao="decidir" data-decisao="descartado" data-item="${i.id}">Descartar</button>` : ''}
    </div></div>`;
}

ACOES.buscar = async b => {
  await api('POST', '/api/campanha/buscar', { id: Number(b.dataset.id) });
  await redesenhar();
};
ACOES['mais-nomes'] = async b => {
  await api('POST', '/api/campanha/mais-nomes', { id: Number(b.dataset.id) });
  toast('Buscando mais nomes, só entre quem ainda não está na lista.');
  const destino = `#/campanha/${b.dataset.id}/lista`;
  if (location.hash !== destino) location.hash = destino; else await redesenhar();
};
ACOES.afrouxar = async b => {
  await api('POST', '/api/campanha/mais-nomes', { id: Number(b.dataset.id), afrouxamento: b.dataset.afrouxamento });
  toast('Buscando com o critério afrouxado, só entre quem ainda não está na lista.');
  await redesenhar();
};

ACOES.decidir = async b => {
  const corpo = { item_id: Number(b.dataset.item), decisao: b.dataset.decisao };
  if (b.dataset.barrado === '1' && corpo.decisao === 'aprovado') {
    return janela(`<form data-form="decidir-motivo" data-item="${corpo.item_id}" data-decisao="aprovado"><h2>Aprovar um nome barrado</h2>
      <div class="aviso">Este nome foi barrado porque os posts mais novos são de outro assunto. Para aprovar mesmo assim, diga por quê.</div>
      <div class="campo"><label>Motivo</label><textarea name="motivo" required></textarea></div>
      <div class="linha"><button class="primario" type="submit">Aprovar com motivo</button><button type="button" class="fantasma" data-acao="janela-fechar">Cancelar</button></div></form>`);
  }
  await api('POST', '/api/lista/decidir', corpo);
  await redesenhar();
};

FORMS['decidir-motivo'] = async f => {
  await api('POST', '/api/lista/decidir', { item_id: Number(f.dataset.item), decisao: f.dataset.decisao, motivo: f.motivo.value });
  fecharJanela(); await redesenhar();
};

ACOES.corrigir = async b => {
  await taxonomia();
  janela(`<form data-form="corrigir" data-item="${b.dataset.item}"><h2>Corrigir @${esc(b.dataset.handle)}</h2>
    <div class="campo"><label>O que está errado</label><select name="campo"><option value="nicho">O nicho</option><option value="frescor">Não posta mais sobre isso</option><option value="outro">Outra coisa</option></select></div>
    <div class="campo"><label>Nicho correto (se o erro for o nicho)</label><select name="nicho_correto"><option value="">Não sei, só não é este</option>${estado.taxonomia.map(n => `<option value="${esc(n.id)}">${esc(n.nome)}</option>`).join('')}</select></div>
    <div class="campo"><label>Motivo</label><textarea name="motivo" required></textarea></div>
    <p class="fraco">Correção de nicho vira rótulo humano na base: a classificação nunca sobrescreve, e o erro não volta na próxima campanha.</p>
    <div class="linha"><button class="primario" type="submit">Corrigir</button><button type="button" class="fantasma" data-acao="janela-fechar">Cancelar</button></div></form>`);
};
FORMS.corrigir = async f => {
  await api('POST', '/api/lista/decidir', { item_id: Number(f.dataset.item), decisao: 'corrigido', campo: f.campo.value, nicho_correto: f.nicho_correto.value || undefined, motivo: f.motivo.value });
  fecharJanela(); await redesenhar();
};

ACOES.escalar = async b => {
  const gs = await gestores();
  if (!gs.length) return toast('Não há gestor ativo para receber o escalonamento.', true);
  janela(`<form data-form="escalar" data-item="${b.dataset.item}"><h2>Escalar @${esc(b.dataset.handle)}</h2>
    <div class="campo"><label>Para</label><select name="para">${gs.map(g => `<option value="${g.id}">${esc(g.nome)} (${esc(g.papel)})</option>`).join('')}</select></div>
    <div class="campo"><label>Motivo</label><textarea name="motivo" required></textarea></div>
    <div class="linha"><button class="primario" type="submit">Escalar</button><button type="button" class="fantasma" data-acao="janela-fechar">Cancelar</button></div></form>`);
};
FORMS.escalar = async f => {
  await api('POST', '/api/lista/decidir', { item_id: Number(f.dataset.item), decisao: 'escalado', para: Number(f.para.value), motivo: f.motivo.value });
  fecharJanela(); await redesenhar();
};

// ───────────────────────────────────── match

const corPct = p => (p >= 90 ? 'ok' : p >= 80 ? 'ac' : p >= 70 ? 'am' : '');
const marcados = new Set();

function linhaMatch(i, c) {
  const comp = i.componentes;
  const falhas = i.requisitos.filter(r => !r.ok);
  return `<div class="item match-linha">
    <label class="marcar">${i.pode ? `<input type="checkbox" class="marca-perfil" value="${i.criador.id}" ${marcados.has(i.criador.id) ? 'checked' : ''} aria-label="Marcar @${esc(i.criador.handle)}">` : ''}</label>
    <div class="match-corpo">
      <div class="item-topo"><span><span class="item-nome">${esc(i.criador.nome)}</span> <a href="#/criador/${i.criador.id}">@${esc(i.criador.handle)}</a>
        ${i.criador.origem === 'semente' ? '<span class="chip">fictício</span>' : ''}</span>
        <span class="pct chip ${corPct(i.pct)}">${num(i.pct)}% de match</span></div>
      <p class="fraco">${esc(i.criador.cidade)}${i.criador.uf ? '/' + esc(i.criador.uf) : ''} · ${num(i.criador.seguidores)} seguidores · engajamento ${num(i.criador.engajamento_pct)}%
        ${i.nicho ? ` · ${esc(i.nicho.nome)} ${num(i.nicho.confianca)}${i.nicho.tipo === 'vizinho' ? ' (vizinho)' : ''}` : ''}
        · classificado em ${i.criador.classificado_em ? quando(i.criador.classificado_em.slice(0, 10)) : '?'}</p>
      <div class="comps">${['nicho', 'marca', 'engajamento', 'atividade'].map(k => `<div class="comp"><span>${k}</span>${barra(comp[k])}<span>${num(Math.round(comp[k]))}</span></div>`).join('')}</div>
      ${falhas.map(r => `<span class="chip ${r.bloqueia ? 'rd' : 'am'}">${esc(r.texto)}</span>`).join(' ')}
    </div></div>`;
}

async function abaMatch(c, cab, q) {
  if (!(c.criterios.nichos || []).length) {
    return pintar(cab + `<div class="cartao vazio">Defina os nichos no Briefing para ver o match.<p></p><a class="botao" href="#/campanha/${c.id}/briefing">Ir para o Briefing</a></div>`);
  }
  if (String(estado.matchDe) !== String(c.id)) { marcados.clear(); estado.matchDe = c.id; }
  const min = q.get('min') || '80', todos = q.get('todos') === '1', pagina = Number(q.get('pagina')) || 1;
  const [r, rod] = await Promise.all([
    api('GET', `/api/campanha/match?id=${c.id}&min=${encodeURIComponent(min)}&todos=${todos ? 1 : 0}&pagina=${pagina}`),
    api('GET', '/api/rodada?chave=busca:' + c.id)
  ]);
  const link = mud => { const n = new URLSearchParams({ min, todos: todos ? '1' : '0', pagina: '1', ...mud }); return `#/campanha/${c.id}/match?${n}`; };
  const paginas = Math.max(1, Math.ceil(r.total / r.por_pagina));
  const f = r.faixas;
  pintar(cab + `<div class="cartao" id="rodada" hidden></div>
    <div class="cartao"><div class="item-topo"><h2>Quem bate com a campanha</h2><span class="fraco">${num(r.analisados)} perfis com o nicho pedido ou vizinho</span></div>
      <p class="fraco">A porcentagem é a mesma nota da lista: nicho ${pctPeso(r, 'nicho')}, marca de referência ${pctPeso(r, 'marca')}, engajamento ${pctPeso(r, 'engajamento')}, atividade ${pctPeso(r, 'atividade')}. Nicho vizinho conta pela metade. Sem modelo e sem custo.</p>
      <div class="numeros">
        ${[90, 80, 70, 60].map(x => `<a class="numero ${String(x) === String(min) ? 'selecionado' : ''}" href="${link({ min: String(x) })}"><b>${num(f[x])}</b><span>${x}% ou mais</span></a>`).join('')}
        <a class="numero ${min === '0' ? 'selecionado' : ''}" href="${link({ min: '0' })}"><b>${num(todos ? r.analisados : r.analisados - r.fora)}</b><span>todos</span></a>
      </div>
      <div class="linha"><label class="chip"><input type="checkbox" data-acao-change="match-todos" ${todos ? 'checked' : ''}> mostrar também quem não pode entrar (${num(r.fora)})</label></div></div>
    <div class="cartao barra-juntar"><div class="item-topo"><span id="qtd-marcados"></span>
      <span class="linha"><button class="pequeno" data-acao="marcar-pagina">Marcar esta página</button><button class="pequeno fantasma" data-acao="desmarcar">Desmarcar</button>
      <button class="primario" data-acao="juntar" data-id="${c.id}">Juntar à lista</button></span></div>
      <p class="fraco">Quem você junta entra na Lista como "a decidir", passa pela conferência de assunto e ganha o porquê. A aprovação continua sendo sua.</p></div>
    ${r.itens.map(i => linhaMatch(i, c)).join('') || '<div class="cartao vazio">Ninguém nesta faixa. Baixe a porcentagem mínima.</div>'}
    <div class="item-topo espaco"><span class="fraco">Página ${num(r.pagina)} de ${num(paginas)} · ${num(r.total)} perfil(is)</span><span class="linha">
      ${r.pagina > 1 ? `<a class="botao pequeno" href="${link({ pagina: String(r.pagina - 1) })}">Anterior</a>` : ''}${r.pagina < paginas ? `<a class="botao pequeno" href="${link({ pagina: String(r.pagina + 1) })}">Próxima</a>` : ''}</span></div>`);
  contarMarcados();
  if (rod.rodando) acompanhar('busca:' + c.id, () => { location.hash = `#/campanha/${c.id}/lista`; });
}

// Os pesos vêm do servidor (lib/match.js, PESOS): a tela nunca diz um peso que o cálculo não usa.
const pctPeso = (r, k) => Math.round((r.pesos || {})[k] * 100) + '%';

function contarMarcados() {
  const el = $('#qtd-marcados');
  if (el) el.textContent = marcados.size ? `${marcados.size} perfil(is) marcado(s)` : 'Marque os perfis que você quer juntar à lista.';
}

ACOES['marcar-pagina'] = () => { for (const i of document.querySelectorAll('.marca-perfil')) { i.checked = true; marcados.add(Number(i.value)); } contarMarcados(); };
ACOES.desmarcar = () => { marcados.clear(); for (const i of document.querySelectorAll('.marca-perfil')) i.checked = false; contarMarcados(); };

ACOES.juntar = async b => {
  if (!marcados.size) return toast('Marque ao menos um perfil.', true);
  await api('POST', '/api/campanha/juntar', { id: Number(b.dataset.id), criadores: [...marcados] });
  const n = marcados.size;
  marcados.clear();
  toast(`Juntando ${n} perfil(is): conferindo o assunto e escrevendo o porquê.`);
  location.hash = `#/campanha/${b.dataset.id}/lista`;
};

ACOES['juntar-um'] = async b => {
  await api('POST', '/api/campanha/juntar', { id: Number(b.dataset.campanha), criadores: [Number(b.dataset.criador)] });
  toast('Juntando à lista da campanha.');
  location.hash = `#/campanha/${b.dataset.campanha}/lista`;
};

// ───────────────────────────────────── convites

const STATUS_CONVITE = { preparado: ['Preparado', 'am'], aberto: ['Aberto, falta registrar o envio', 'ac'], enviado: ['Enviado', 'ac'], aceitou: ['Aceitou', 'ok'],
  recusou: ['Recusou', 'rd'], sem_resposta: ['Sem resposta', ''], encerrado: ['Encerrado', ''] };
const NOME_CANAL = { whatsapp: 'WhatsApp', email: 'E-mail', instagram: 'Direct do Instagram' };

function aderenciaConvite(nota) {
  return Number.isFinite(nota)
    ? `<span class="chip ac">${num(Math.round(nota))}% de aderência</span>`
    : '<span class="chip">Aderência indisponível</span>';
}

async function abaConvites(c, cab, conviteId) {
  const [lista, rod] = await Promise.all([api('GET', '/api/campanha/convites?id=' + c.id), api('GET', '/api/rodada?chave=convites:' + c.id)]);
  const p = lista.progresso;
  const semConvite = lista.aprovados.length;
  if (!conviteId) {
    const proximo = lista.itens.find(x => x.lembrar) || lista.itens.find(x => x.status === 'aberto') || lista.itens.find(x => x.status === 'preparado');
    if (proximo) conviteId = proximo.id;
  }
  const topo = `<div class="cartao" id="rodada" hidden></div>
    <div class="cartao"><div class="item-topo"><h2>${num(p.aceitos)} de ${num(p.meta)} aceites · ${num(pct(p.aceitos, p.meta))}% da meta</h2>
      <span class="linha">${semConvite && !rod.rodando ? `<button class="primario" data-acao="preparar-convites" data-id="${c.id}">Preparar ${num(semConvite)} convite(s)</button>` : ''}
      ${p.vagas_abertas ? `<button data-acao="mais-nomes" data-id="${c.id}">Repor ${num(p.vagas_abertas)} vaga(s)</button>` : ''}
      ${lista.itens.length ? `<button class="${p.pausado ? 'primario' : 'perigo'}" data-acao="pausar-convites" data-id="${c.id}" data-pausar="${p.pausado ? 0 : 1}">${p.pausado ? 'Retomar convites' : 'Pausar convites'}</button>` : ''}</span></div>
      ${p.pausado ? '<div class="bloqueio">Convites pausados: nada abre e nenhum lembrete sai até você retomar.</div>' : ''}
      ${barra(pct(p.aceitos, p.meta))}
      <p><small>${num(p.por_enviar)} por enviar · ${num(p.aguardando)} aguardando · ${num(p.recusados)} recusaram · ${num(p.sem_resposta)} sem resposta · ${num(p.vagas_abertas)} vaga(s) aberta(s)</small></p>
      <p class="fraco">O sistema não envia nada: ele monta o convite, confere as travas e abre o aplicativo com o texto pronto. Quem envia é você.</p></div>`;
  const aprovados = semConvite ? `<section class="cartao"><h2>Aprovados para convidar (${num(semConvite)})</h2>
    ${lista.aprovados.map(x => `<div class="item"><div class="item-topo">
      <span><b>${esc(x.nome)}</b> <small>@${esc(x.handle)}</small></span>${aderenciaConvite(x.nota)}</div>
      ${x.porque ? `<small>${esc(x.porque)}</small>` : ''}</div>`).join('')}</section>` : '';
  const tabela = lista.itens.length ? `<div class="cartao"><h2>Convites (${lista.itens.length})</h2>${lista.itens.map(x => {
    const [r, cor] = STATUS_CONVITE[x.status] || [x.status, ''];
    return `<a class="item item-topo convite-linha ${x.id === conviteId ? 'selecionado' : ''}" href="#/campanha/${c.id}/convites/${x.id}">
      <span><b>${esc(x.nome)}</b> <small>@${esc(x.handle)} · ${esc(NOME_CANAL[x.canal] || x.canal)}</small></span>
      <span class="linha">${aderenciaConvite(x.nota)}${x.bloqueios ? `<span class="chip rd">${num(x.bloqueios)} bloqueio(s)</span>` : ''}${x.lembrar ? '<span class="chip am">lembrar hoje</span>' : ''}<span class="chip ${cor}">${esc(r)}</span></span></a>`;
  }).join('')}</div>` : semConvite ? '' : '<div class="cartao vazio">Aprove nomes na Lista para preparar convites.</div>';
  const item = lista.itens.find(x => x.id === conviteId);
  const painel = conviteId
    ? `<div class="grade-2"><div id="convite"><div class="cartao vazio">Carregando o convite...</div></div><div>${aprovados + tabela}</div></div>`
    : aprovados + tabela;
  pintar(cab + topo + painel);
  if (conviteId) await mostrarConvite(conviteId, c, item);
  if (rod.rodando) acompanhar('convites:' + c.id, () => redesenhar());
}

async function mostrarConvite(id, c, item) {
  const v = await api('GET', '/api/convite?id=' + id);
  const cv = v.convite;
  const editavel = ['preparado', 'aberto'].includes(cv.status);
  const [r, cor] = STATUS_CONVITE[cv.status] || [cv.status, ''];
  let html = `<div class="cartao" data-convite="${cv.id}" data-campanha="${c.id}" data-ficticio="${v.ficticio ? 1 : 0}">
    <div class="item-topo"><h2>${esc(v.criador.nome)} <small><a href="#/criador/${v.criador.id}">@${esc(v.criador.handle)}</a></small></h2><span class="linha">${aderenciaConvite(item?.nota)}<span class="chip ${cor}">${esc(r)}</span></span></div>
    ${item?.porque ? `<p class="porque">${esc(item.porque)}</p>` : ''}
    ${v.ficticio ? '<div class="aviso">Criador fictício da semente: o convite não abre em aplicativo nenhum. Serve para a demonstração.</div>' : ''}
    <div id="travas">${travasHtml(v)}</div>`;
  if (editavel) {
    html += `<div class="duas"><div class="campo"><label>Canal</label><select name="canal" data-acao-change="trocar-canal">${v.canais.map(k => `<option value="${k}" ${k === cv.canal ? 'selected' : ''}>${esc(NOME_CANAL[k] || k)}</option>`).join('')}</select></div>
      ${cv.canal === 'email' ? `<div class="campo"><label>Assunto</label><input name="assunto" value="${esc(v.assunto)}"></div>` : '<div></div>'}</div>
      <div class="campo"><label>Texto ${v.editado ? '<span class="chip am">editado por você</span>' : ''}</label><textarea class="texto-convite" name="texto">${esc(v.texto)}</textarea></div>
      <p><small>${esc(v.base)}</small></p>
      ${cv.canal === 'instagram' && v.partes.length > 1 ? `<div class="aviso">O Direct corta mensagens longas: o texto foi dividido em ${v.partes.length} partes. Copie e cole uma de cada vez.</div>
        <div class="linha">${v.partes.map((_, n) => `<button class="pequeno" data-acao="copiar-parte" data-n="${n}">Copiar parte ${n + 1}</button>`).join('')}</div>` : ''}
      <div class="linha espaco"><button class="primario" data-acao="copiar-abrir">Copiar e abrir</button>
        ${cv.status === 'aberto' ? '<button class="primario" data-acao="enviei">Enviei, próximo</button>' : ''}
        <button data-acao="salvar-convite">Salvar edição</button>
        <button class="fantasma" data-acao="refazer-convite">Refazer o texto</button></div>
      <div id="abrir-resultado"></div>`;
  } else {
    html += `<div class="post texto-lido">${esc(v.texto)}</div>
      <p><small>${cv.enviado_em ? 'Enviado em ' + quando(cv.enviado_em) : ''}${cv.respondido_em ? ' · resposta em ' + quando(cv.respondido_em) : ''}${cv.lembrete_em ? ' · lembrete previsto para ' + quando(cv.lembrete_em) : ''}${cv.lembrado_em ? ' · lembrado em ' + quando(cv.lembrado_em) : ''}</small></p>`;
    if (['enviado', 'sem_resposta', 'aceitou', 'recusou'].includes(cv.status)) {
      html += `<h3>Resposta</h3><div class="linha">
        <button class="pequeno ${cv.status === 'aceitou' ? 'primario' : ''}" data-acao="resposta" data-status="aceitou">Aceitou</button>
        <button class="pequeno ${cv.status === 'recusou' ? 'primario' : ''}" data-acao="resposta" data-status="recusou">Recusou</button>
        <button class="pequeno ${cv.status === 'sem_resposta' ? 'primario' : ''}" data-acao="resposta" data-status="sem_resposta">Sem resposta</button>
        <button class="pequeno perigo" data-acao="resposta" data-status="sair">Pediu para sair</button></div>`;
    }
    if (cv.status === 'enviado') {
      const hoje = item && item.lembrar;
      html += `<div class="${hoje ? 'aviso' : ''} espaco">${hoje ? 'Hoje é o dia do lembrete, no meio do prazo de resposta. ' : ''}
        <button class="pequeno" data-acao="lembrete">Preparar lembrete</button></div><div id="lembrete"></div>`;
    }
  }
  html += '</div>';
  $('#convite').innerHTML = html;
}

function travasHtml(v) {
  return (v.bloqueios || []).map(b => `<div class="bloqueio">Bloqueio: ${esc(b)}</div>`).join('')
    + (v.avisos || []).map(a => `<div class="aviso">Aviso: ${esc(a)}</div>`).join('');
}

const cartaoConvite = el => el.closest('[data-convite]');
function dadosConvite(card) {
  const corpo = { id: Number(card.dataset.convite) };
  const t = card.querySelector('[name="texto"]'); if (t) corpo.texto = t.value;
  const a = card.querySelector('[name="assunto"]'); if (a) corpo.assunto = a.value;
  const k = card.querySelector('[name="canal"]'); if (k) corpo.canal = k.value;
  return corpo;
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* cai para a seleção manual abaixo */ }
  // Sem permissão de área de transferência (navegador antigo, página sem foco): seleção e cópia à moda antiga.
  const t = document.createElement('textarea');
  t.value = texto; document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove(); return ok;
}

ACOES['preparar-convites'] = async b => {
  await api('POST', '/api/campanha/preparar-convites', { id: Number(b.dataset.id) });
  const destino = `#/campanha/${b.dataset.id}/convites`;
  if (location.hash !== destino) location.hash = destino; else await redesenhar();
};

ACOES['pausar-convites'] = async b => {
  const pausar = b.dataset.pausar === '1';
  if (pausar && !await confirmar('Pausar convites', '<p>Nenhum convite desta campanha abre, nenhum lembrete sai e a reposição automática para até você retomar. Respostas que chegarem ainda podem ser registradas.</p>', 'Pausar')) return;
  await api('PATCH', '/api/campanha?id=' + b.dataset.id, { convites_pausados: pausar });
  toast(pausar ? 'Convites pausados.' : 'Convites retomados.');
  await redesenhar();
};

ACOES['salvar-convite'] = async b => {
  const v = await api('POST', '/api/convite/salvar', dadosConvite(cartaoConvite(b)));
  $('#travas').innerHTML = travasHtml(v);
  toast(v.bloqueios.length ? 'Salvo, mas ainda há bloqueio.' : 'Edição salva.');
};

ACOES['refazer-convite'] = async b => {
  const card = cartaoConvite(b);
  const k = card.querySelector('[name="canal"]');
  if (!await confirmar('Refazer o texto', '<p>O texto volta a ser escrito do zero e a sua edição se perde.</p>', 'Refazer')) return;
  await api('POST', '/api/convite/refazer', { id: Number(card.dataset.convite), canal: k ? k.value : undefined });
  await redesenhar();
};

ACOES['copiar-abrir'] = async b => {
  const card = cartaoConvite(b);
  const ficticio = card.dataset.ficticio === '1';
  // A aba abre já, dentro do clique: aberta depois da resposta do servidor,
  // o navegador do celular a trata como pop-up e bloqueia. Fictício não abre nada.
  const aba = ficticio ? null : window.open('', '_blank');
  let r;
  try { r = await api('POST', '/api/convite/abrir', dadosConvite(card)); } catch (e) { if (aba) aba.close(); throw e; }
  $('#travas').innerHTML = travasHtml(r);
  const res = $('#abrir-resultado');
  if (!r.ok) {
    if (aba) aba.close();
    res.innerHTML = '<div class="bloqueio">Não abri: corrija os bloqueios acima e tente de novo.</div>';
    return;
  }
  const texto = r.convite.canal === 'instagram' ? r.partes[0] : r.texto;
  const copiou = await copiar(texto);
  if (r.link) {
    if (aba) { aba.opener = null; aba.location.href = r.link; }
    res.innerHTML = `<div class="ok-msg">${copiou ? 'Texto copiado.' : 'Não consegui copiar: selecione o texto e copie.'}
      <a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">Abrir o ${esc(NOME_CANAL[r.convite.canal])}</a>. Depois de enviar, clique em "Enviei, próximo".</div>`;
  } else {
    if (aba) aba.close();
    res.innerHTML = `<div class="aviso">${esc(r.aviso_ficticio || 'Sem link para este canal.')} ${copiou ? 'O texto foi copiado.' : ''} Para a demonstração, siga com "Enviei, próximo".</div>`;
  }
  if (!card.querySelector('[data-acao="enviei"]')) b.insertAdjacentHTML('afterend', ' <button class="primario" data-acao="enviei">Enviei, próximo</button>');
};

ACOES['copiar-parte'] = async b => {
  const v = await api('POST', '/api/convite/salvar', dadosConvite(cartaoConvite(b)));
  const n = Number(b.dataset.n);
  toast(await copiar(v.partes[n] || '') ? `Parte ${n + 1} copiada.` : 'Não consegui copiar.');
};

ACOES.enviei = async b => {
  const card = cartaoConvite(b);
  await api('POST', '/api/convite/enviei', { id: Number(card.dataset.convite) });
  toast('Envio registrado. O lembrete fica para o meio do prazo.');
  const destino = `#/campanha/${card.dataset.campanha}/convites`;
  if (location.hash !== destino) location.hash = destino; else await redesenhar();
};

ACOES.resposta = async b => {
  const card = cartaoConvite(b);
  if (b.dataset.status === 'sair' && !await confirmar('Pediu para sair', '<p>Esta pessoa vai para "não contatar" e nunca mais recebe convite, de nenhuma campanha.</p>', 'Registrar', true)) return;
  await api('POST', '/api/convite/resposta', { id: Number(card.dataset.convite), status: b.dataset.status });
  toast('Resposta registrada.');
  await redesenhar();
};

ACOES.lembrete = async b => {
  const r = await api('POST', '/api/convite/lembrete', { id: Number(cartaoConvite(b).dataset.convite) });
  estado.lembrete = r;
  $('#lembrete').innerHTML = `<div class="post texto-lido">${esc(r.texto)}</div>${travasHtml(r)}
    ${r.ok ? `<div class="linha"><button class="pequeno primario" data-acao="copiar-lembrete">Copiar${r.link ? ' e abrir' : ''}</button>
    <button class="pequeno" data-acao="lembrei">Lembrei</button></div>${r.ficticio ? '<p class="fraco">Criador fictício: nada abre.</p>' : ''}` : ''}`;
};
ACOES['copiar-lembrete'] = async () => {
  const r = estado.lembrete || {};
  if (r.link) window.open(r.link, '_blank', 'noopener');
  toast(await copiar(r.texto || '') ? 'Lembrete copiado.' : 'Não consegui copiar.');
};
ACOES.lembrei = async b => {
  await api('POST', '/api/convite/lembrei', { id: Number(cartaoConvite(b).dataset.convite) });
  toast('Lembrete registrado.'); await redesenhar();
};

/** Trocar de canal muda o texto (o Direct tem partes, o e-mail tem assunto): grava e redesenha. */
async function trocarCanal(sel) {
  await api('POST', '/api/convite/salvar', { id: Number(cartaoConvite(sel).dataset.convite), canal: sel.value });
  await redesenhar();
}

// ───────────────────────────────────── valor e andamento

function abaValor(c, eventos) {
  return `<div class="grade-2"><form class="cartao" data-form="valor" data-id="${c.id}"><h2>Contrato fechado</h2>
    <p class="fraco">O valor que a marca fechou com a agência por esta campanha. Entra no painel de impacto.</p>
    <div class="duas"><div class="campo"><label>Valor (R$)</label><input name="valor_contrato" type="number" min="0" step="0.01" value="${esc(c.valor_contrato || '')}"></div>
    <div class="campo"><label>Fechado em</label><input name="contrato_fechado_em" type="date" value="${esc(c.contrato_fechado_em || '')}"></div></div>
    <div class="linha"><button class="primario" type="submit">Salvar valor</button>
    ${c.valor_contrato ? `<span class="chip ok">${brl(c.valor_contrato)} em ${quando(c.contrato_fechado_em)}</span>` : ''}</div>
    <h2 class="espaco">Andamento</h2><div class="linha">
      ${c.status !== 'concluida' ? `<button type="button" data-acao="status-campanha" data-id="${c.id}" data-status="concluida">Marcar como concluída</button>` : ''}
      ${c.status !== 'encerrada' ? `<button type="button" class="perigo" data-acao="status-campanha" data-id="${c.id}" data-status="encerrada">Encerrar</button>` : ''}
      ${['concluida', 'encerrada'].includes(c.status) ? `<button type="button" data-acao="status-campanha" data-id="${c.id}" data-status="rascunho">Reabrir</button>` : ''}</div></form>
    <div class="cartao"><h2>Linha do tempo</h2>${eventos.map(e => `<p><small>${quando(e.criado_em)} · ${esc(e.usuario_nome || 'sistema')}</small><br>${esc(e.texto)}</p>`).join('') || '<p class="fraco">Nada ainda.</p>'}</div></div>`;
}

FORMS.valor = async f => {
  await api('PATCH', '/api/campanha?id=' + f.dataset.id, { valor_contrato: Number(f.valor_contrato.value || 0), contrato_fechado_em: f.contrato_fechado_em.value || undefined });
  toast('Valor salvo.'); await redesenhar();
};
ACOES['status-campanha'] = async b => {
  await api('PATCH', '/api/campanha?id=' + b.dataset.id, { status: b.dataset.status });
  toast('Campanha atualizada.'); await redesenhar();
};

// ───────────────────────────────────── base

const SAUDE = { ativo: 'Ativo', parado: 'Parado', fora_do_idioma: 'Fora do idioma' };
const CLASSIF = { ok: 'Classificado', pendente: 'Pendente', em_lote: 'Em lote', sem_material: 'Sem material', erro: 'Erro' };

async function telaBase(filtros) {
  await taxonomia();
  const [r, cls] = await Promise.all([api('GET', '/api/criadores?' + filtros.toString()), api('GET', '/api/classificacao')]);
  const f = k => esc(filtros.get(k) || '');
  const opc = (mapa, atual) => Object.entries(mapa).map(([k, v]) => `<option value="${esc(k)}" ${k === atual ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const paginas = Math.max(1, Math.ceil(r.total / r.por_pagina));
  const irPara = p => { const q = new URLSearchParams(filtros); q.set('pagina', p); return '#/base/' + q.toString(); };
  const exportar = new URLSearchParams(filtros); exportar.delete('pagina');
  pintar(`<div class="cabeca"><div><h1>Base</h1><p class="fraco">${num(r.total)} criador(es) com estes filtros.</p></div>
    <div class="linha">${papelMin('gestor') ? `<a class="botao" href="/api/criadores/exportar?${esc(exportar.toString())}" download>Exportar CSV</a>` : ''}</div></div>
    <form class="cartao" data-form="filtros"><div class="grade filtros">
      <div class="campo"><label>Busca</label><input name="q" value="${f('q')}" placeholder="nome, @, bio ou legenda"></div>
      <div class="campo"><label>Nicho (confiança 60 ou mais)</label><select name="nicho"><option value="">Todos</option>${opc(Object.fromEntries(estado.taxonomia.map(n => [n.id, n.nome])), filtros.get('nicho'))}</select></div>
      <div class="campo"><label>Seguidores</label><div class="duas"><input name="min" type="number" placeholder="mínimo" value="${f('min')}"><input name="max" type="number" placeholder="máximo" value="${f('max')}"></div></div>
      <div class="campo"><label>UF</label><input name="uf" maxlength="2" value="${f('uf')}"></div>
      <div class="campo"><label>Saúde</label><select name="saude"><option value="">Todas</option>${opc(SAUDE, filtros.get('saude'))}</select></div>
      <div class="campo"><label>Classificação</label><select name="classificacao"><option value="">Todas</option>${opc(CLASSIF, filtros.get('classificacao'))}</select></div>
    </div><div class="linha"><button class="primario" type="submit">Filtrar</button><a class="botao fantasma" href="#/base">Limpar</a></div></form>
    <div class="grade-2"><div class="cartao rolavel"><table class="tabela"><thead><tr><th>Criador</th><th>Nichos</th><th>Seguidores</th><th class="some-celular">Saúde</th></tr></thead><tbody>
      ${r.criadores.map(c => `<tr><td><a href="#/criador/${c.id}"><b>${esc(c.nome)}</b></a><br><small>@${esc(c.handle)} · ${esc(c.cidade)}${c.uf ? '/' + esc(c.uf) : ''}</small>
        ${c.nao_contatar ? '<br><span class="chip rd">não contatar</span>' : ''}${!c.escopo_contato ? ' <span class="chip am">sem consentimento de contato</span>' : ''}</td>
        <td>${(c.nichos || []).map(n => `<span class="chip ${n.confianca >= 60 ? 'ac' : 'am'}">${esc(n.nome)} ${num(n.confianca)}</span>`).join(' ') || `<small>${esc(CLASSIF[c.classificacao_status || 'pendente'] || c.classificacao_status)}</small>`}</td>
        <td>${num(c.seguidores)}<br><small>${num(c.engajamento_pct)}%</small></td><td class="some-celular">${esc(SAUDE[c.saude] || c.saude)}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Ninguém com estes filtros.</td></tr>'}
      </tbody></table>
      <div class="item-topo espaco"><span class="fraco">Página ${num(r.pagina)} de ${num(paginas)}</span><span class="linha">
        ${r.pagina > 1 ? `<a class="botao pequeno" href="${irPara(r.pagina - 1)}">Anterior</a>` : ''}${r.pagina < paginas ? `<a class="botao pequeno" href="${irPara(r.pagina + 1)}">Próxima</a>` : ''}</span></div></div>
      <div>${cartaoClassificacao(cls)}${papelMin('gestor') ? cartaoImportar() : ''}
      ${papelMin('admin') ? `<div class="cartao"><h2>Semente fictícia</h2><p class="fraco">2 mil criadores inventados (@..._ficNNNN, e-mail @exemplo.test) com os casos do brief, e a campanha de exemplo. Recusa se a base já tiver gente real.</p>
        <button data-acao="semente">Popular a semente</button></div>` : ''}</div></div>`);
}

function cartaoClassificacao(s) {
  const st = s.por_status || {};
  const est = s.estimativa || {};
  const lotes = s.lotes || [];
  return `<div class="cartao"><h2>Classificação por nicho</h2>
    <p class="linha">${Object.entries(st).map(([k, v]) => `<span class="chip">${esc(CLASSIF[k] || k)}: ${num(v)}</span>`).join(' ')}</p>
    <p>${num(s.pendentes)} perfil(is) para classificar. Custo pelo Claude em lote: ${usd(est.usd_total)} (${usd(est.usd_por_perfil)} por perfil)${est.base === 'medido' ? ', pela média medida' : ' <span class="chip am">estimativa</span>'}.</p>
    ${s.modelo_disponivel ? '' : '<div class="aviso">Sem chave do Claude: só a classificação por palavras funciona.</div>'}
    ${lotes.length ? `<p><small>Lotes: ${lotes.map(l => esc(l.status)).join(', ')}</small></p>` : ''}
    ${papelMin('gestor') ? `<div class="linha"><button data-acao="classificar-palavras">Classificar por palavras (grátis)</button>
      <button data-acao="classificar-lote" ${s.modelo_disponivel ? '' : 'disabled'}>Classificar em lote</button>
      ${lotes.some(l => l.status === 'enviado') ? '<button data-acao="conferir-lotes">Conferir lotes</button>' : ''}</div>` : ''}</div>`;
}

function cartaoImportar() {
  return `<form class="cartao" data-form="importar"><h2>Importar</h2>
    <p class="fraco">CSV ou XLSX. O @ é a chave: quem já existe é atualizado, ninguém é apagado, e "não contatar" nunca desliga por importação.</p>
    <div class="campo"><label>O que é o arquivo</label><select name="tipo"><option value="criadores">Criadores</option><option value="posts">Posts (legendas)</option></select></div>
    <div class="campo"><label>Arquivo</label><input name="arquivo" type="file" accept=".csv,.xlsx,text/csv" required></div>
    <button class="primario" type="submit">Importar</button><div id="importar-resultado"></div></form>`;
}

FORMS.filtros = f => {
  const q = new URLSearchParams();
  for (const k of ['q', 'nicho', 'min', 'max', 'uf', 'saude', 'classificacao']) if (f[k].value) q.set(k, f[k].value);
  location.hash = '#/base/' + q.toString();
};

function lerArquivo(arq, comoBinario) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error('Não consegui ler o arquivo.'));
    r.onload = () => {
      if (!comoBinario) return resolve(r.result);
      const bytes = new Uint8Array(r.result);
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      resolve(btoa(s));
    };
    if (comoBinario) r.readAsArrayBuffer(arq); else r.readAsText(arq, 'utf-8');
  });
}

FORMS.importar = async f => {
  const arq = f.arquivo.files[0];
  if (!arq) return toast('Escolha um arquivo.', true);
  const xlsx = /\.xlsx$/i.test(arq.name);
  const conteudo = await lerArquivo(arq, xlsx);
  const r = await api('POST', '/api/criadores/importar', { formato: xlsx ? 'xlsx' : 'csv', conteudo, tipo: f.tipo.value, origem: arq.name });
  const simples = Object.entries(r).filter(([, v]) => typeof v !== 'object');
  const listas = Object.values(r).filter(Array.isArray).flat().slice(0, 10);
  $('#importar-resultado').innerHTML = `<div class="ok-msg">${simples.map(([k, v]) => `${esc(k.replace(/_/g, ' '))}: ${esc(v)}`).join(' · ')}</div>
    ${listas.map(e => `<div class="aviso">${esc(typeof e === 'string' ? e : JSON.stringify(e))}</div>`).join('')}`;
  toast('Importação feita.');
};

ACOES['classificar-palavras'] = async () => {
  const r = await api('POST', '/api/classificacao/palavras', { limite: 2000 });
  toast(`${num(r.processados)} processado(s): ${num(r.ok)} com nicho, ${num(r.sem_rotulo)} sem nicho claro, ${num(r.sem_material)} sem material.`);
  await redesenhar();
};

ACOES['classificar-lote'] = async () => {
  try {
    await api('POST', '/api/classificacao/lote', {});
  } catch (e) {
    if (e.status !== 409 || !e.dados || !e.dados.precisa_confirmar) throw e;
    const est = e.dados.estimativa || {};
    const ok = await confirmar('Confirmar o lote', `<p>${esc(e.message)}</p><p>Custo estimado: <b>${usd(est.usd_total)}</b> para ${num(est.perfis)} perfis.
      O teto reserva o pior caso antes de enviar.</p>`, 'Enviar o lote');
    if (!ok) return;
    await api('POST', '/api/classificacao/lote', { confirmar: true });
  }
  toast('Lote enviado. Use "Conferir lotes" mais tarde; a rotina também confere sozinha.');
  await redesenhar();
};

ACOES['conferir-lotes'] = async () => {
  const r = await api('POST', '/api/classificacao/conferir', {});
  toast('Lotes conferidos: ' + Object.entries(r).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', '));
  await redesenhar();
};

ACOES.semente = async () => {
  if (!await confirmar('Popular a semente', '<p>Cria 2 mil criadores fictícios e a campanha de exemplo. Só funciona com a base sem gente real.</p>', 'Popular')) return;
  const r = await api('POST', '/api/criadores/semente', {});
  toast(r.ja_existia ? 'A semente já estava no banco.' : `${num(r.criadores)} criadores fictícios criados.`);
  await redesenhar();
};

// ───────────────────────────────────── ficha do criador

async function telaCriador(id) {
  await taxonomia();
  const [r, mt] = await Promise.all([api('GET', '/api/criador?id=' + id), api('GET', '/api/criador/match?id=' + id)]);
  const c = r.criador;
  const posts = new Map(r.posts.map(p => [p.post_id, p]));
  pintar(`<div class="cabeca"><div><p class="fraco"><a href="#/base">Base</a></p><h1>${esc(c.nome)}</h1>
      <p class="fraco">@${esc(c.handle)} · ${esc(c.cidade)}${c.uf ? '/' + esc(c.uf) : ''}${c.origem === 'semente' ? ' · <span class="chip">fictício</span>' : ''}</p></div>
    <div class="linha">${c.nao_contatar ? '<span class="chip rd">não contatar</span>' : `<button class="perigo" data-acao="nao-contatar" data-id="${c.id}">Não contatar</button>`}
      <button data-acao="classificar-um" data-id="${c.id}">Classificar de novo</button></div></div>
    <div class="numeros">
      <div class="numero"><b>${num(c.seguidores)}</b><span>seguidores</span></div>
      <div class="numero"><b>${num(c.engajamento_pct)}%</b><span>engajamento</span></div>
      <div class="numero"><b>${num(c.posts_30d)}</b><span>posts em 30 dias</span></div>
      <div class="numero"><b>${esc(SAUDE[c.saude] || c.saude || '?')}</b><span>última postagem ${quando(c.ultima_postagem_em) || '?'}</span></div></div>
    <div class="grade-2"><div>
      <div class="cartao"><h2>Dados</h2>
        <p>${esc(c.bio)}</p>
        <p><small>Consentimento em ${quando(c.consentimento_em) || '?'} · leitura por IA: ${c.escopo_ia ? 'sim' : '<b>não</b>'} · contato: ${c.escopo_contato ? 'sim' : '<b>não</b>'}
        · português em ${num(c.pt_pct)}% dos posts · leitura ${c.leitura_confiavel ? 'confiável' : '<b>não confiável</b>'}</small></p>
        <p><small>E-mail ${esc(c.email || '?')} · WhatsApp ${esc(c.whatsapp || '?')}</small></p></div>
      <div class="cartao"><h2>Nichos com prova</h2>
        ${r.nichos.map(n => `<div class="item"><div class="item-topo"><span><span class="chip ${n.confianca >= 60 ? 'ac' : 'am'}">${esc(n.nome)} ${num(n.confianca)}${n.confianca < 60 ? ' · a conferir' : ''}</span>
          <small>${n.origem === 'humano' ? 'rótulo humano' : 'por ' + esc(n.origem)} em ${quando(n.classificado_em)}</small></span>
          ${n.origem === 'humano' && !n.confianca ? '' : `<button class="pequeno perigo" data-acao="rotulo" data-id="${c.id}" data-nicho="${esc(n.nicho)}" data-eh="0">Não é deste nicho</button>`}</div>
          ${(n.prova || []).map(pid => posts.get(pid)).filter(Boolean).map(p => `<div class="post">${quando(p.publicado_em)} · ${esc(p.legenda)}</div>`).join('')}</div>`).join('') || '<p class="fraco">Sem nicho ainda.</p>'}
        <div class="linha"><select id="nicho-novo" aria-label="Nicho">${estado.taxonomia.map(n => `<option value="${esc(n.id)}">${esc(n.nome)}</option>`).join('')}</select>
          <button class="pequeno" data-acao="rotulo" data-id="${c.id}" data-eh="1">É deste nicho</button></div></div>
      <div class="cartao"><h2>Match com as campanhas abertas</h2>
        ${mt.campanhas.map(m => `<div class="item"><div class="item-topo"><span><a href="#/campanha/${m.campanha.id}/match"><b>${esc(m.campanha.marca)}</b></a> <small>${esc(m.campanha.titulo)}</small></span>
          <span class="pct chip ${corPct(m.pct)}">${num(m.pct)}% de match</span></div>
          ${barra(m.pct)}
          <p>${m.requisitos.filter(x => !x.ok).map(x => `<span class="chip ${x.bloqueia ? 'rd' : 'am'}">${esc(x.texto)}</span>`).join(' ') || '<span class="chip ok">cumpre todos os requisitos</span>'}</p>
          ${m.pode ? `<button class="pequeno primario" data-acao="juntar-um" data-campanha="${m.campanha.id}" data-criador="${c.id}">Juntar à lista desta campanha</button>` : ''}</div>`).join('') || '<p class="fraco">Nenhuma campanha aberta com nichos definidos.</p>'}</div>
      <div class="cartao"><h2>Campanhas</h2>${r.campanhas.map(k => `<p><a href="#/campanha/${k.id}/lista">${esc(k.marca)} ${esc(k.titulo)}</a>
        <small>· ${esc(k.decisao || '')}${k.convite ? ' · convite ' + esc(k.convite) : ''}</small></p>`).join('') || '<p class="fraco">Nenhuma.</p>'}</div>
      <div class="cartao"><h2>Histórico</h2>${r.eventos.map(e => `<p><small>${quando(e.criado_em)} · ${esc(e.usuario_nome || 'sistema')}</small><br>${esc(e.texto)}</p>`).join('') || '<p class="fraco">Nada.</p>'}</div>
    </div>
    <div class="cartao"><h2>Posts guardados (${r.posts.length})</h2>${r.posts.map(p => `<div class="post"><b>${quando(p.publicado_em)}</b>${p.publi ? ' <span class="chip am">publi</span>' : ''} · ${esc(p.tipo)}
      · ${num(p.curtidas)} curtidas<br>${esc(p.legenda)}<br><small>${esc(p.hashtags)} ${esc(p.mencoes)}</small></div>`).join('') || '<p class="fraco">Nenhum post guardado.</p>'}</div></div>`);
}

ACOES.rotulo = b => {
  const nicho = b.dataset.nicho || $('#nicho-novo').value;
  const eh = b.dataset.eh === '1';
  janela(`<form data-form="rotulo" data-id="${b.dataset.id}" data-nicho="${esc(nicho)}" data-eh="${eh ? 1 : 0}"><h2>${eh ? 'É' : 'Não é'} de ${esc(nomeNicho(nicho))}</h2>
    <p class="fraco">Vira rótulo humano: a classificação automática nunca sobrescreve.</p>
    <div class="campo"><label>Motivo</label><textarea name="motivo" required></textarea></div>
    <div class="linha"><button class="primario" type="submit">Gravar</button><button type="button" class="fantasma" data-acao="janela-fechar">Cancelar</button></div></form>`);
};
FORMS.rotulo = async f => {
  await api('POST', '/api/criador/rotulo', { id: Number(f.dataset.id), nicho: f.dataset.nicho, eh: f.dataset.eh === '1', motivo: f.motivo.value });
  fecharJanela(); toast('Rótulo gravado.'); await redesenhar();
};

ACOES['nao-contatar'] = b => janela(`<form data-form="nao-contatar" data-id="${b.dataset.id}"><h2>Não contatar</h2>
  <div class="bloqueio">Esta pessoa nunca mais recebe convite, de nenhuma campanha, e os convites ainda não enviados são encerrados. Não se desfaz pelo painel.</div>
  <div class="campo"><label>Motivo</label><textarea name="motivo" required></textarea></div>
  <div class="linha"><button class="perigo" type="submit">Marcar como não contatar</button><button type="button" class="fantasma" data-acao="janela-fechar">Cancelar</button></div></form>`);
FORMS['nao-contatar'] = async f => {
  await api('POST', '/api/criador/nao-contatar', { id: Number(f.dataset.id), motivo: f.motivo.value });
  fecharJanela(); toast('Marcado como não contatar.'); await redesenhar();
};

ACOES['classificar-um'] = async b => {
  const r = await api('POST', '/api/criador/classificar', { id: Number(b.dataset.id) });
  toast('Classificação: ' + (r.status || 'feita'));
  await redesenhar();
};

// ───────────────────────────────────── impacto

async function telaImpacto(mes) {
  const r = await api('GET', '/api/impacto' + (mes ? '?mes=' + encodeURIComponent(mes) : ''));
  const taxa = t => (t === null || t === undefined ? 'sem dados' : Math.round(t * 100) + '%');
  const horas = r.listas.horas_ate_aprovar;
  const horasTxt = horas === null || horas === undefined ? 'sem dados'
    : typeof horas === 'number' ? num(Math.round(horas * 10) / 10) + ' h' : esc(JSON.stringify(horas));
  pintar(`<div class="cabeca"><div><h1>Impacto</h1><p class="fraco">Período: ${esc(r.periodo)}</p></div>
    <form class="linha" data-form="impacto"><input type="month" name="mes" value="${esc(mes)}" aria-label="Mês"><button type="submit">Filtrar</button><a class="botao fantasma" href="#/impacto">Todo o período</a></form></div>
    <div class="numeros">
      <div class="numero"><b>${num(r.contratos.fechados)}</b><span>contrato(s) fechado(s)</span></div>
      <div class="numero"><b>${brl(r.contratos.receita_brl)}</b><span>receita lançada</span></div>
      <div class="numero"><b>${usd(r.custo_ia.usd)}</b><span>custo do Claude, medido</span></div>
      <div class="numero"><b>${taxa(r.listas.taxa_sem_correcao)}</b><span>listas aprovadas sem correção</span></div>
      <div class="numero"><b>${taxa(r.convites.taxa_aceite)}</b><span>taxa de aceite</span></div></div>
    <div class="grade">
      <div class="cartao"><h2>Listas</h2><p>${num(r.listas.aprovadas)} aprovada(s), ${num(r.listas.sem_correcao)} sem correção. Tempo até aprovar: ${horasTxt}.</p>
        <p class="fraco">${esc(r.listas.base)}</p></div>
      <div class="cartao"><h2>Convites</h2><p>${num(r.convites.enviados)} enviado(s) · ${num(r.convites.aceitos)} aceite(s) · ${num(r.convites.recusados)} recusa(s) · ${num(r.convites.sem_resposta)} sem resposta · ${num(r.convites.aguardando)} aguardando</p></div>
      <div class="cartao"><h2>Custo do Claude</h2>
        ${Object.entries(r.custo_ia.por_uso).map(([k, v]) => `<p>${esc(k)}: ${usd(v)}</p>`).join('') || '<p class="fraco">Nenhuma chamada no período.</p>'}
        ${r.custo_ia.por_campanha.map(k => `<p><small>${esc(k.marca)} ${esc(k.titulo)}: ${usd(k.usd)}${k.valor_contrato ? ' · contrato ' + brl(k.valor_contrato) : ''}</small></p>`).join('')}
        <p class="fraco">${esc(r.custo_ia.base)}</p></div>
      <div class="cartao"><h2>Classificação</h2><p>${num(r.classificacao.perfis)} perfil(is) classificado(s), ${num(r.classificacao.pelo_modelo)} pelo modelo.</p>
        <p>Custo por perfil: ${usd(r.classificacao.usd_por_perfil)}${r.classificacao.base === 'medido' ? ', medido' : ' <span class="chip am">estimativa</span>'}</p></div>
      <div class="cartao"><h2>Justiça por faixa de seguidores</h2><table class="tabela"><thead><tr><th>Faixa</th><th>Sugeridos</th><th>Convidados</th></tr></thead><tbody>
        ${Object.entries(r.justica.por_faixa).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${num(v.sugeridos)}</td><td>${num(v.convidados)}</td></tr>`).join('')}</tbody></table>
        <p class="fraco">${esc(r.justica.base)}</p></div>
      <div class="cartao"><h2>Energia <span class="chip am">estimativa</span></h2>
        ${r.energia.wh === null ? `<p>${esc(r.energia.motivo)}</p>` : `<p>${num(r.energia.wh)} Wh, com fator de ${num(r.energia.fator_wh_por_milhao)} Wh por milhão de tokens.</p><p class="fraco">Fonte do fator: ${esc(r.energia.fonte)}</p>`}</div>
    </div><p class="fraco">${esc(r.observacao)}</p>`);
}
FORMS.impacto = f => { location.hash = '#/impacto/' + (f.mes.value || ''); };

// ───────────────────────────────────── usuários e conta

async function telaUsuarios() {
  if (!papelMin('admin')) return pintar('<div class="cartao bloqueio">Só o admin gerencia usuários.</div>');
  const { usuarios } = await api('GET', '/api/usuarios');
  pintar(`<div class="cabeca"><h1>Usuários</h1></div><div class="grade-2">
    <div class="cartao rolavel"><table class="tabela"><thead><tr><th>Pessoa</th><th>Papel</th><th>Situação</th></tr></thead><tbody>
    ${usuarios.map(u => `<tr><td><b>${esc(u.nome)}</b><br><small>${esc(u.email)}</small>${u.assinatura ? '' : '<br><span class="chip am">sem assinatura: convite barrado</span>'}</td>
      <td><select data-acao-change="papel" data-id="${u.id}" aria-label="Papel">${['vendedor', 'gestor', 'admin'].map(p => `<option ${p === u.papel ? 'selected' : ''}>${p}</option>`).join('')}</select></td>
      <td>${u.ativo ? '<span class="chip ok">ativo</span>' : '<span class="chip">inativo</span>'}
        ${u.id !== estado.usuario.id ? `<button class="pequeno" data-acao="ativar" data-id="${u.id}" data-ativo="${u.ativo ? 0 : 1}">${u.ativo ? 'Desativar' : 'Ativar'}</button>` : ''}</td></tr>`).join('')}
    </tbody></table><p class="fraco">Cada pessoa edita a própria assinatura em "Minha conta", clicando no próprio nome no topo.</p></div>
    <form class="cartao" data-form="novo-usuario"><h2>Novo usuário</h2>
      <div class="campo"><label>Nome</label><input name="nome" required></div>
      <div class="campo"><label>E-mail</label><input name="email" type="email" required autocomplete="off"></div>
      <div class="campo"><label>Papel</label><select name="papel"><option>vendedor</option><option>gestor</option><option>admin</option></select></div>
      <div class="campo"><label>Senha inicial (10 caracteres ou mais)</label><input name="senha" type="password" minlength="10" required autocomplete="new-password"></div>
      <div class="campo"><label>Assinatura dos convites</label><input name="assinatura" placeholder="Nome, cargo, agência"></div>
      <button class="primario" type="submit">Criar</button></form></div>`);
}
FORMS['novo-usuario'] = async f => {
  await api('POST', '/api/usuarios', { nome: f.nome.value, email: f.email.value, papel: f.papel.value, senha: f.senha.value, assinatura: f.assinatura.value });
  estado.gestores = null; toast('Usuário criado.'); await redesenhar();
};
ACOES.ativar = async b => {
  await api('PATCH', '/api/usuarios?id=' + b.dataset.id, { ativo: b.dataset.ativo === '1' });
  estado.gestores = null; await redesenhar();
};
async function mudarPapel(sel) {
  await api('PATCH', '/api/usuarios?id=' + sel.dataset.id, { papel: sel.value });
  estado.gestores = null; toast('Papel alterado.'); await redesenhar();
}

async function telaConta() {
  const u = estado.usuario;
  pintar(`<div class="cabeca"><h1>Minha conta</h1></div><form class="cartao" data-form="conta">
    <p>${esc(u.nome)} · ${esc(u.email)} · ${esc(u.papel)}</p>
    <div class="campo"><label>Assinatura dos convites</label><input name="assinatura" value="${esc(u.assinatura)}" placeholder="Nome, cargo, agência" maxlength="300"></div>
    ${u.assinatura ? '' : '<div class="bloqueio">Sem assinatura, todo convite seu é barrado: a pessoa precisa saber quem está escrevendo.</div>'}
    <div class="campo"><label>Nova senha (deixe em branco para manter)</label><input name="senha" type="password" minlength="10" autocomplete="new-password"></div>
    <button class="primario" type="submit">Salvar</button></form>`);
}
FORMS.conta = async f => {
  const corpo = { assinatura: f.assinatura.value };
  if (f.senha.value) corpo.senha = f.senha.value;
  const r = await api('PATCH', '/api/usuarios?id=' + estado.usuario.id, corpo);
  estado.usuario = r.usuario; toast('Conta salva.'); montarTopo(); await redesenhar();
};

// ───────────────────────────────────── delegação

FORMS.entrar = async f => {
  const r = await api('POST', '/api/login', { email: f.email.value, senha: f.senha.value });
  estado.usuario = r.usuario; montarTopo();
  await rota();
};

FORMS.instalacao = async f => {
  const r = await api('POST', '/api/instalacao', { codigo: f.codigo.value, nome: f.nome.value, email: f.email.value, senha: f.senha.value, assinatura: f.assinatura.value });
  estado.usuario = r.usuario; montarTopo();
  await rota();
};

ACOES.sair = async () => {
  await api('POST', '/api/sair', {}).catch(() => {});
  estado.usuario = null; estado.gestores = null; telaEntrar();
};
ACOES['janela-fechar'] = () => fecharJanela();
ACOES['janela-ok'] = () => { if (confirmarOk) { const f = confirmarOk; confirmarOk = null; f(); } };

document.addEventListener('submit', async ev => {
  const f = ev.target.closest('[data-form]');
  if (!f || !FORMS[f.dataset.form]) return;
  ev.preventDefault();
  const botoes = [...f.querySelectorAll('button[type="submit"]')];
  botoes.forEach(b => { b.disabled = true; });
  try { await FORMS[f.dataset.form](f); } catch (e) { falhou(e); } finally { botoes.forEach(b => { b.disabled = false; }); }
});

document.addEventListener('click', async ev => {
  if (ev.target.id === 'fundo') return fecharJanela();
  const b = ev.target.closest('[data-acao]');
  if (!b || !ACOES[b.dataset.acao]) return;
  ev.preventDefault();
  // Um clique por vez: ação lenta (rodada, abrir convite) não pode disparar duas vezes.
  if (b.dataset.ocupado) return;
  b.dataset.ocupado = '1';
  if (b.tagName === 'BUTTON') b.disabled = true;
  try { await ACOES[b.dataset.acao](b, ev); } catch (e) { falhou(e); } finally { delete b.dataset.ocupado; if (b.tagName === 'BUTTON') b.disabled = false; }
});

document.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.classList.contains('marcador')) el.closest('label').classList.toggle('ac', el.checked);
  if (el.classList.contains('marca-perfil')) { if (el.checked) marcados.add(Number(el.value)); else marcados.delete(Number(el.value)); contarMarcados(); }
  const a = el.dataset && el.dataset.acaoChange;
  try {
    if (a === 'trocar-canal') await trocarCanal(el);
    else if (a === 'papel') await mudarPapel(el);
    else if (a === 'match-todos') {
      const q = new URLSearchParams(location.hash.split('?')[1] || '');
      q.set('todos', el.checked ? '1' : '0'); q.set('pagina', '1');
      location.hash = location.hash.split('?')[0] + '?' + q;
    }
  } catch (e) { falhou(e); }
});

document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecharJanela(); });

(async () => {
  try {
    estado.usuario = (await api('GET', '/api/eu')).usuario;
  } catch { return telaEntrar(); }
  montarTopo();
  await rota();
})();
