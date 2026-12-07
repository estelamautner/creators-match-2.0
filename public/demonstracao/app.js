const iconPaths = {
  logo: '<path d="M4 9a4 4 0 0 1 7-2.7l1 1.2 1-1.2A4 4 0 0 1 20 9c0 4-8 9.5-8 9.5S4 13 4 9Z"/><path d="m8 11 2 2 3-3 2 2 2-2"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
  message: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H4l1.8-3.8A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 11.5h7"/>',
  box: '<path d="M4 7 12 3l8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4m-8 4v10M8 5l8 4"/>',
  chart: '<path d="M4 4v16h16M8 15v-3m4 3V8m4 7V5"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5h8v2M3 12c5 3 13 3 18 0m-9 0v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="M12 21s7-3.5 7-9V6l-7-3-7 3v6c0 5.5 7 9 7 9Z"/><path d="m9.5 12 1.6 1.6 3.4-3.4"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  spark: '<path d="M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Z"/>',
  sliders: '<path d="M4 7h16M4 12h16M4 17h16"/><path d="M8 5v4m7 1v4m-4 1v4"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  ig: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="3.3"/><path d="M17 7.2h.1"/>',
  tiktok: '<path d="M14 4v11a4 4 0 1 1-4-4m4-7c.7 2.8 2.3 4.4 5 4.8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="m4 16 10-10 4 4L8 20H4v-4Zm8-8 4 4m0-8 2-2 4 4-2 2"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4m-11 5v4h14v-4"/>'
};

function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + '</svg>';
}

const topics = ['Gastronomia', 'Beleza', 'Moda', 'Lifestyle', 'Viagens', 'Bem-estar', 'Pets'];
const cities = ['São Paulo', 'Pinheiros, São Paulo', 'Guarulhos', 'Osasco', 'Santo André', 'Rio de Janeiro', 'Niterói', 'Belo Horizonte', 'Curitiba', 'Recife'];
const networks = ['Instagram', 'TikTok'];
const sample = {
  id: 'brunch', name: 'Brunch de lançamento', company: 'Flor de Lima', handle: '@flordelima.demo',
  reward: 'Brunch para duas pessoas no café Flor de Lima', kind: 'servico',
  briefing: 'Apresentar o brunch do café Flor de Lima a creators de gastronomia de São Paulo. Convidar pelo Instagram para uma experiência para duas pessoas, com publicação opcional.',
  topic: 'Gastronomia', city: 'São Paulo', network: 'Instagram', max: 30000, selected: [], invites: {}
};

const creators = [
  {id:'luiza', name:'Luiza Prado', handle:'@luiza.prova.demo', city:'Pinheiros, São Paulo', topics:['Gastronomia','Lifestyle'], network:'Instagram', followers:8400, engagement:6.4, image:1, post:'Meu sábado em Pinheiros: dois cafés de bairro para descobrir. #publi'},
  {id:'rafael', name:'Rafael Nunes', handle:'@rafael.degarfo.demo', city:'São Paulo', topics:['Gastronomia','Viagens'], network:'Instagram', followers:12300, engagement:5.8, image:2, post:'Um roteiro a pé pelos meus lugares favoritos para almoçar em SP. #publi'},
  {id:'bela', name:'Bela Castro', handle:'@bela.emsp.demo', city:'São Paulo', topics:['Gastronomia','Lifestyle'], network:'Instagram', followers:6200, engagement:5.2, image:3, post:'Experimentei um brunch vegetariano e contei o que pedir. #publi'},
  {id:'mei', name:'Mei Sato', handle:'@meilistademesa.demo', city:'Guarulhos', topics:['Gastronomia','Bem-estar'], network:'Instagram', followers:11700, engagement:6.1, image:4, post:'Padarias autorais para salvar para o fim de semana. #publi'},
  {id:'caio', name:'Caio Lima', handle:'@caio.vizinho.demo', city:'Osasco', topics:['Gastronomia','Viagens'], network:'Instagram', followers:4800, engagement:5.7, image:5, post:'Voltei ao mercado de bairro para o festival de quitutes. #publi'},
  {id:'julia', name:'Júlia Reis', handle:'@julia.bairro.demo', city:'São Paulo', topics:['Lifestyle','Gastronomia'], network:'Instagram', followers:9700, engagement:5.6, image:6, post:'Um passeio pela Vila Madalena com parada para um café. #publi'},
  {id:'marina', name:'Marina Paes', handle:'@marina.sempressa.demo', city:'Rio de Janeiro', topics:['Beleza','Bem-estar'], network:'Instagram', followers:18700, engagement:5.7, image:7, post:'Testei esta rotina de cuidados e voltei para contar o resultado. #publi'},
  {id:'ivo', name:'Ivo Ribeiro', handle:'@ivo.ochapeu.demo', city:'Curitiba', topics:['Moda','Viagens'], network:'Instagram', followers:7300, engagement:4.9, image:8, post:'Três peças para montar looks diferentes no mesmo fim de semana. #publi'},
  {id:'bia', name:'Bia Luz', handle:'@bialuz.estudio.demo', city:'São Paulo', topics:['Beleza','Moda'], network:'Instagram', followers:14100, engagement:5.1, image:9, post:'Fiz uma maquiagem completa com produtos de marcas locais. #publi'},
  {id:'yasmin', name:'Yasmin Rocha', handle:'@yasmin.rotas.demo', city:'São Paulo', topics:['Gastronomia','Viagens'], network:'TikTok', followers:15300, engagement:7.2, post:'O que cabe em um domingo de café e feira no centro. #publi'},
  {id:'leo', name:'Leo Pontes', handle:'@leo.experimenta.demo', city:'Santo André', topics:['Gastronomia','Lifestyle'], network:'TikTok', followers:5100, engagement:5.9, post:'Fui a um empório da região e montei uma cesta de queijos. #publi'},
  {id:'mila', name:'Mila Torres', handle:'@mila.guia.demo', city:'Niterói', topics:['Gastronomia','Viagens'], network:'Instagram', followers:10600, engagement:5.6, post:'Onde almoçar depois de uma manhã no MAC. #publi'},
  {id:'nina', name:'Nina Felix', handle:'@nina.achados.demo', city:'Belo Horizonte', topics:['Moda','Beleza'], network:'TikTok', followers:22600, engagement:7.1, post:'Garimpei três peças em uma loja independente do centro. #publi'},
  {id:'toni', name:'Toni Sá', handle:'@toni.no.recife.demo', city:'Recife', topics:['Viagens','Gastronomia'], network:'Instagram', followers:13200, engagement:6.2, post:'Passeio pelo Recife Antigo com meus cantinhos preferidos. #publi'},
  {id:'lia', name:'Lia Monte', handle:'@lia.compet.demo', city:'São Paulo', topics:['Pets','Lifestyle'], network:'Instagram', followers:3600, engagement:6.8, post:'Visitei um espaço de banho e tosa com minha cachorra. #publi'},
  {id:'dani', name:'Dani Assis', handle:'@dani.flui.demo', city:'São Paulo', topics:['Bem-estar','Beleza'], network:'TikTok', followers:11100, engagement:6.7, post:'Primeira aula de pilates do mês em um estúdio de bairro. #publi'},
  {id:'marcos', name:'Marcos Viana', handle:'@marcos.fora.demo', city:'Rio de Janeiro', topics:['Pets','Viagens'], network:'TikTok', followers:8900, engagement:6.7, post:'Roteiro pet friendly para aproveitar o sábado. #publi'},
  {id:'eva', name:'Eva Santos', handle:'@eva.mesa.demo', city:'Curitiba', topics:['Gastronomia','Bem-estar'], network:'Instagram', followers:27800, engagement:4.3, post:'Provei o menu de uma chef que produz tudo localmente. #publi'},
  {id:'miro', name:'Miro Costa', handle:'@miro.viagem.demo', city:'São Paulo', topics:['Gastronomia'], network:'Instagram', followers:42000, engagement:8.6, post:'Dicas para visitar duas cafeterias do bairro. #publi'},
  {id:'helo', name:'Helô Azevedo', handle:'@helo.cafe.demo', city:'São Paulo', topics:['Gastronomia'], network:'Instagram', followers:6900, engagement:7.1, post:'Meu café favorito depois de uma caminhada.'},
  {id:'luna', name:'Luna Vieira', handle:'@luna.mesas.demo', city:'São Paulo', topics:['Gastronomia'], network:'Instagram', followers:5800, engagement:7.3, public:false, post:'Um café local para começar o dia. #publi'}
];

const views = [
  ['discover','Descoberta','compass'], ['invites','Convites','message'],
  ['track','Acompanhamento','box'], ['report','Relatório','chart']
];
const statusNames = { waiting:'Aguardando resposta', accepted:'Aceitou', declined:'Recusou', no_reply:'Sem resposta' };
const storeKey = 'creator-match-prototipo-v1';
const stateUrl = '/api/demonstracao/estado';
const $ = (query, root = document) => root.querySelector(query);
const main = $('#main');
const dialog = $('#dialog');
const integer = new Intl.NumberFormat('pt-BR');
const decimals = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:1});

function h(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
}

function sampleState() {
  return {active:sample.id, campaigns:[structuredClone(sample)]};
}

function loadLocalState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey));
    if (saved?.campaigns?.some(item => item.id === saved.active)) return saved;
  } catch {
    // The sample remains available when browser storage is blocked.
  }
  return sampleState();
}

let state;
let serverVersion;
let pendingSave = Promise.resolve();
let syncBlocked = false;
let view = 'discover';
let sort = 'match';
let feedbackTimer;

function campaign() {
  return state.campaigns.find(item => item.id === state.active);
}

function save() {
  if (serverVersion !== undefined) {
    const snapshot = structuredClone(state);
    pendingSave = pendingSave.then(async () => {
      if (syncBlocked) return;
      const response = await fetch(stateUrl, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({versao:serverVersion, estado:snapshot}),
        signal: AbortSignal.timeout(8000)
      });
      if (response.status === 409) {
        syncBlocked = true;
        showToast('Outra sessão alterou a campanha. Recarregue a página para sincronizar.', 'info');
        return;
      }
      if (response.status === 401) {
        syncBlocked = true;
        showToast('Sua sessão expirou. Entre pelo painel para voltar a salvar.', 'info');
        return;
      }
      if (!response.ok) throw new Error('Falha ao salvar a demonstração.');
      serverVersion = (await response.json()).versao;
    }).catch(() => showToast('O servidor não confirmou o salvamento. Tente novamente.', 'info'));
    return;
  }
  try {
    localStorage.setItem(storeKey, JSON.stringify(state));
  } catch {
    showToast('Sessão temporária. O navegador bloqueou o salvamento.', 'info');
  }
}

function profile(id) {
  return creators.find(item => item.id === id);
}

function selected() {
  return campaign().selected.filter(id => !campaign().invites[id] && profile(id));
}

function inviteRows() {
  return Object.entries(campaign().invites).flatMap(([id, record]) => {
    const creator = profile(id);
    return creator ? [{creator, record}] : [];
  });
}

function showToast(message, iconName = 'check') {
  const toast = $('#toast');
  toast.innerHTML = icon(iconName) + h(message);
  toast.hidden = false;
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

function option(value, title, current) {
  return '<option value="' + h(value) + '"' + (value === current ? ' selected' : '') + '>' + h(title) + '</option>';
}

function field(name, title, value, choices, caption) {
  const options = choices.map(item => Array.isArray(item) ? option(item[0], item[1], value) : option(item, item, value)).join('');
  return '<label class="field"><span>' + h(title) + '</span><select name="' + h(name) + '">' + options + '</select>' +
    (caption ? '<small>' + h(caption) + '</small>' : '') + '</label>';
}

function input(name, title, value, settings = '') {
  return '<label class="field"><span>' + h(title) + '</span><input name="' + h(name) + '" value="' + h(value) + '" ' + settings + '></label>';
}

function button(title, action, iconName, style = '', data = {}) {
  const attrs = Object.entries(data).map(([key, value]) => ' data-' + key + '="' + h(value) + '"').join('');
  return '<button type="button" class="button ' + style + '" data-action="' + h(action) + '"' + attrs + '>' +
    (iconName ? icon(iconName) : '') + h(title) + '</button>';
}

function avatar(creator, size = '') {
  const initials = creator.name.split(' ').slice(0,2).map(part => part[0]).join('');
  return '<span class="avatar ' + size + '" aria-hidden="true">' + (creator.image ?
    '<img src="assets/avatar-' + creator.image + '.webp" width="192" height="192" alt="">' : h(initials)) + '</span>';
}

function creatorIdentity(creator, size = '') {
  return '<div class="creator-id">' + avatar(creator, size) + '<div><h3>' + h(creator.name) + '</h3><p class="handle">' +
    h(creator.handle) + '</p></div></div>';
}

function chip(title, iconName) {
  return '<span class="chip">' + (iconName ? icon(iconName) : '') + h(title) + '</span>';
}

function chips(creator) {
  return '<div class="chips">' + chip(creator.topics[0]) +
    chip(creator.city, 'pin') + chip(creator.network, creator.network === 'Instagram' ? 'ig' : 'tiktok') + '</div>';
}

const saoPauloMetro = ['São Paulo','Pinheiros, São Paulo','Guarulhos','Osasco','Santo André'];
const rioMetro = ['Rio de Janeiro','Niterói'];
const cityCenters = {'Pinheiros, São Paulo':'São Paulo'};

function locationMatch(city, target) {
  if (!target) return [30, 'Busca aberta a qualquer cidade.'];
  if ((cityCenters[city] ?? city) === (cityCenters[target] ?? target)) return [30, 'Está na mesma cidade da campanha.'];
  if ([saoPauloMetro, rioMetro].some(group => group.includes(city) && group.includes(target))) return [21, 'Está na região metropolitana da campanha.'];
  return [0, 'Está fora da região da campanha.'];
}

function qualify(creator, criteria) {
  const nicheIndex = creator.topics.indexOf(criteria.topic);
  const niche = !criteria.topic ? [45, 'Busca aberta a todos os nichos.'] : [
    [45, 'Nicho principal alinhado com a campanha.'],
    [35, 'Nicho da campanha aparece como tema secundário.']
  ][nicheIndex] ?? [0, 'O nicho da campanha não aparece no perfil.'];
  const city = locationMatch(creator.city, criteria.city);
  const engagement = Math.min(15, Math.round(creator.engagement * 2.3));
  const previous = creator.public !== false && /#publi\b/i.test(creator.post);
  const evidence = [
    {label:'Nicho', points:niche[0], max:45, description:niche[1]},
    {label:'Localização', points:city[0], max:30, description:city[1]},
    {label:'Engajamento', points:engagement, max:15, description:decimals.format(creator.engagement) + '% no perfil simulado.'},
    {label:'Histórico de #publi', points:previous ? 10 : 0, max:10, description:'Publicação anterior com identificação de parceria no conjunto simulado.'}
  ];
  const eligible = niche[0] > 0 && city[0] > 0 && previous && creator.followers <= criteria.max &&
    (!criteria.network || creator.network === criteria.network);
  return {creator, evidence, eligible, score:evidence.reduce((sum, item) => sum + item.points, 0)};
}

function matches(criteria) {
  const comparators = {
    match:(a,b) => b.score - a.score || b.creator.engagement - a.creator.engagement,
    engagement:(a,b) => b.creator.engagement - a.creator.engagement,
    followers:(a,b) => a.creator.followers - b.creator.followers
  };
  return creators.map(creator => qualify(creator, criteria)).filter(result => result.eligible).sort(comparators[sort]);
}

function scorePill(score, label = 'Aderência ao briefing') {
  return '<span class="score" title="' + h(label) + '" aria-label="' + h(label) + ': ' + h(score) + '%">' +
    icon('spark') + h(score) + '%</span>';
}

function creatorFacts(creator) {
  return '<div class="creator-facts"><div><strong>' + integer.format(creator.followers) +
    '</strong><small>seguidores</small></div><div><strong>' + decimals.format(creator.engagement) +
    '%</strong><small>engajamento</small></div></div>';
}

function creatorCard(result) {
  const {creator, score, evidence} = result;
  const active = selected().includes(creator.id);
  const invited = Boolean(campaign().invites[creator.id]);
  const location = evidence[1].points === 21 ? 'Região próxima' : campaign().city ? 'Mesma cidade' : creator.city;
  const niche = !campaign().topic ? creator.topics[0] : creator.topics[0] !== campaign().topic ? 'Nicho complementar' : 'Nicho alinhado';
  const action = invited ? button('Ver convite', 'go', 'message', 'soft', {view:'invites'}) :
    '<button type="button" class="button soft" data-action="toggle" data-id="' + creator.id + '" aria-pressed="' + active + '">' +
    icon(active ? 'check' : 'plus') + (active ? 'Selecionado' : 'Selecionar') + '</button>';
  return '<article class="creator-card' + (active ? ' is-selected' : '') + '"><div class="creator-top">' +
    creatorIdentity(creator) + scorePill(score) + '</div>' + chips(creator) + creatorFacts(creator) +
    '<p class="fit-line">' + icon('check') + h(location + ' · ' + niche + ' · #publi') + '</p><div class="card-actions">' +
    button('Ver perfil', 'profile', null, '', {id:creator.id}) + action + '</div></article>';
}

function empty(iconName, title, detail, action = '') {
  return '<div class="empty"><span class="empty-icon">' + icon(iconName) + '</span><h2>' + h(title) + '</h2><p>' +
    h(detail) + '</p>' + action + '</div>';
}

function notice(message, iconName = 'info') {
  return '<div class="notice">' + icon(iconName) + '<span>' + h(message) + '</span></div>';
}

function pageTitle(title, detail, action = '') {
  return '<div class="page-heading"><div><h1>' + h(title) + '</h1><p>' + h(detail) + '</p></div>' + action + '</div>';
}

function discover() {
  const criteria = campaign();
  const results = matches(criteria);
  const count = selected().length;
  return `<section class="hero">
    <div class="hero-copy"><div class="eyebrow">${icon('spark')} Descoberta de creators</div>
      <h1>Encontre os <em>creators certos.</em></h1>
      <p>Busque perfis públicos para a sua campanha e entenda o que aproxima cada creator da sua marca.</p>
    </div>
    <div class="orbit" aria-hidden="true">
      <span class="orbit-ring"></span><span class="orbit-ring r2"></span><span class="orbit-ring r3"></span>
      <span class="orbit-photo one"><img src="assets/avatar-1.webp" alt=""></span>
      <span class="orbit-photo two"><img src="assets/avatar-2.webp" alt=""></span>
      <span class="orbit-photo three"><img src="assets/avatar-3.webp" alt=""></span>
      <span class="orbit-spark">${icon('spark')}</span><span class="orbit-dot"></span><span class="orbit-dot d2"></span><span class="orbit-dot d3"></span>
    </div>
  </section>
  <form id="filter-form" data-form="filters">
    <section class="panel filters" aria-labelledby="briefing-title">
      <div class="panel-heading"><h2 id="briefing-title">Briefing da campanha</h2>
        ${button('Editar campanha', 'edit', 'edit', 'text compact')}
      </div>
      <label class="field"><span>O que a campanha precisa?</span>
        <textarea name="briefing" maxlength="6000" rows="4" placeholder="Descreva o objetivo, o perfil de creator e a experiência oferecida.">${h(criteria.briefing)}</textarea>
        <small>Na demonstração, os filtros abaixo orientam a busca.</small>
      </label>
      <button class="button compact" type="submit" name="saveBriefing">Salvar briefing</button>
    </section>
    <section class="panel filters" aria-labelledby="filters-title">
      <div class="panel-heading"><h2 id="filters-title">${icon('sliders')} Critérios de descoberta</h2></div>
      <div class="filter-grid">
      ${field('topic','Nicho',criteria.topic,[['','Todos os nichos'],...topics])}
      ${field('city','Cidade ou região',criteria.city,[['','Todas as cidades'],...cities])}
      ${field('network','Rede social',criteria.network,[['','Todas as redes'],...networks])}
      ${field('max','Seguidores',criteria.max,[5000,10000,20000,30000].map(n => [n, 'Até ' + n/1000 + ' mil']))}
        <button class="button primary" type="submit" name="search">${icon('search')} Buscar perfis</button>
      </div>
    </section>
  </form>
  <section aria-labelledby="results-title">
    <div class="section-heading">
      <div><h2 id="results-title">Creators recomendados</h2><p>${results.length} ${results.length === 1 ? 'perfil encontrado' : 'perfis encontrados'} na busca simulada fora da base.</p></div>
      <div class="section-actions">
        <select id="sort" aria-label="Ordenar recomendações">
          ${option('match','Maior aderência',sort)}${option('engagement','Maior engajamento',sort)}${option('followers','Menos seguidores',sort)}
        </select>
        ${count ? button('Ver seleção (' + count + ')', 'go', null, 'primary', {view:'invites'}) : ''}
      </div>
    </div>
    ${results.length ? '<div class="card-grid">' + results.map(creatorCard).join('') + '</div>' :
      empty('search', 'Nenhum perfil encontrado', 'Experimente ampliar a faixa de seguidores ou mudar a região, o nicho ou a rede.')}
  </section>
  <p class="footer-note">${icon('info')} A busca simula perfis públicos com histórico de #publi. A parceria é por produto ou serviço, sem cachê nem garantia de postagem.</p>`;
}

function inviteStatus(record) {
  const style = {waiting:'wait',accepted:'good',declined:'stop',no_reply:'stop'}[record.response];
  return '<span class="status ' + style + '">' + statusNames[record.response] + '</span>';
}

function inviteScore(creator, record) {
  return Number.isInteger(record?.score)
    ? scorePill(record.score, 'Aderência ao registrar o convite')
    : scorePill(qualify(creator, campaign()).score, 'Aderência ao briefing atual');
}

function invitePage() {
  const queue = selected().map(profile);
  const records = inviteRows();
  const replacement = records.some(({record}) => ['declined','no_reply'].includes(record.response));
  let content = pageTitle('Convites', 'Prepare convites em nome do perfil social da empresa e simule as respostas.',
    button('Buscar creators', 'go', 'search', '', {view:'discover'}));
  if (!queue.length && !records.length) return content + empty('message', 'Sua seleção está vazia',
    'Adicione creators na Descoberta para preparar o primeiro convite.',
    button('Explorar recomendações', 'go', 'compass', 'primary', {view:'discover'}));
  content += notice('Canal simulado. A parceria oferece produto ou serviço sem cachê e sem compromisso de postagem.', 'shield');
  if (queue.length) {
    content += '<h2 class="tracker-title">Prontos para convidar (' + queue.length + ')</h2><div class="stack">' + queue.map(creator =>
      '<article class="panel row">' + creatorIdentity(creator, 'small') + inviteScore(creator) + '<div class="row-actions">' +
      button('Remover', 'toggle', null, 'text compact', {id:creator.id}) +
      button('Preparar convite', 'compose', 'message', 'primary compact', {id:creator.id}) + '</div></article>').join('') + '</div>';
  }
  if (records.length) {
    content += '<h2 class="tracker-title">Histórico de convites (' + records.length + ')</h2><div class="stack">' +
      records.map(({creator,record}) => '<article class="panel row">' + creatorIdentity(creator, 'small') + inviteScore(creator,record) +
      '<div class="stage-info">' + inviteStatus(record) + '<small>' + h(record.sender) + ' via ' + creator.network + '</small></div><div class="row-actions">' +
      button('Ver mensagem', 'message', null, 'compact', {id:creator.id}) +
      (record.response === 'waiting' ? button('Simular resposta', 'respond', null, 'soft compact', {id:creator.id}) : '') +
      '</div></article>').join('') + '</div>';
  }
  return content + (replacement ?
    '<div class="section-heading"><p>Você pode buscar mais perfis para substituir convites recusados ou sem resposta.</p>' +
    button('Buscar substitutos', 'go', 'search', 'soft', {view:'discover'}) + '</div>' : '');
}

function trackingStage(record) {
  if (record.fulfillment === 'confirmed') return record.kind === 'produto' ? 'Produto recebido' : 'Serviço realizado';
  if (record.fulfillment === 'started') return record.kind === 'produto' ? 'Produto enviado' : 'Serviço agendado';
  return record.kind === 'produto' ? 'Aguardando envio' : 'Aguardando agendamento';
}

function dateLabel(date) {
  if (!date) return '';
  return new Intl.DateTimeFormat('pt-BR', {dateStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(date));
}

function trackingRow(creator, record) {
  let action;
  let info = '';
  if (!record.fulfillment) {
    action = button(record.kind === 'produto' ? 'Registrar envio' : 'Registrar agendamento', 'fulfill', null, 'primary compact', {id:creator.id});
  } else if (record.fulfillment === 'started') {
    action = button(record.kind === 'produto' ? 'Confirmar recebimento' : 'Confirmar realização', 'fulfill', 'check', 'primary compact', {id:creator.id});
    info = 'Registrado em ' + dateLabel(record.fulfillmentAt);
  } else if (record.post) {
    action = button('Editar resultado', 'result', 'edit', 'compact', {id:creator.id});
    info = record.post.state === 'posted' ? 'Conteúdo registrado' : 'Sem postagem';
  } else {
    action = button('Registrar resultado', 'result', 'plus', 'soft compact', {id:creator.id});
    info = 'Postagem opcional';
  }
  return '<article class="panel row">' + creatorIdentity(creator, 'small') + '<div class="stage-info">' +
    '<span class="status ' + (record.fulfillment === 'confirmed' ? 'good' : 'wait') + '">' +
    trackingStage(record) + '</span>' + (info ? '<small>' + h(info) + '</small>' : '') +
    '</div><div class="row-actions">' + action + '</div></article>';
}

function trackingPage() {
  const accepted = inviteRows().filter(({record}) => record.response === 'accepted');
  const content = pageTitle('Acompanhamento', 'Registre as entregas de produto ou as experiências das pessoas que aceitaram.');
  if (!accepted.length) return content + empty('box', 'Nenhum aceite registrado',
    'Simule o aceite de um convite para acompanhar o envio do produto ou a realização do serviço.',
    button('Abrir convites', 'go', 'message', 'primary', {view:'invites'}));
  return content + notice('O registro de conteúdo é opcional. A entrega do produto ou serviço não obriga o creator a postar.') +
    '<div class="stack">' + accepted.map(({creator,record}) => trackingRow(creator,record)).join('') + '</div>';
}

function totals() {
  const records = inviteRows().map(row => row.record);
  const count = predicate => records.filter(predicate).length;
  const countResponse = response => count(record => record.response === response);
  const published = records.filter(record => record.post?.state === 'posted');
  return {
    invites:records.length, accepted:countResponse('accepted'), waiting:countResponse('waiting'),
    declined:countResponse('declined'), noReply:countResponse('no_reply'),
    underway:count(record => record.fulfillment === 'started'),
    delivered:count(record => record.fulfillment === 'confirmed'),
    posts:published.length, noPost:count(record => record.post?.state === 'none'),
    views:published.reduce((sum, record) => sum + record.post.views, 0),
    interactions:published.reduce((sum, record) => sum + record.post.interactions, 0)
  };
}

function metric(label, value, detail) {
  return '<div class="panel metric"><span>' + h(label) + '</span><strong>' + integer.format(value) +
    '</strong><small>' + h(detail) + '</small></div>';
}

function stat(label, value) {
  return '<div class="stat-line"><span>' + h(label) + '</span><strong>' + h(typeof value === 'number' ? integer.format(value) : value) + '</strong></div>';
}

function reportPage() {
  const counts = totals();
  const rate = counts.invites ? decimals.format(counts.accepted / counts.invites * 100) + '% dos convites' : 'Taxa de aceite indisponível';
  return pageTitle('Relatório', 'Veja o resumo da campanha ' + campaign().name + '.',
    counts.invites ? button('Baixar CSV', 'export', 'download', '') : '') +
    notice('Os totais são calculados a partir das simulações que você registrou nesta campanha.', 'chart') +
    '<div class="report-grid">' + metric('Convites simulados',counts.invites,counts.waiting + ' aguardando resposta') +
    metric('Aceites',counts.accepted,rate) + metric('Entregas confirmadas',counts.delivered,counts.underway + ' em andamento') +
    metric('Publicações registradas',counts.posts,counts.noPost + ' sem postagem') + '</div>' +
    '<div class="report-detail"><section class="panel"><h2>Respostas aos convites</h2>' +
    stat('Aguardando resposta',counts.waiting) + stat('Aceitaram',counts.accepted) + stat('Recusaram',counts.declined) +
    stat('Sem resposta',counts.noReply) + '</section><section class="panel"><h2>Resultados de conteúdo</h2>' +
    stat('Visualizações informadas',counts.views) + stat('Interações informadas',counts.interactions) + stat('Sem postagem registrada',counts.noPost) +
    '<p class="footer-note">' + icon('info') + 'Visualizações e interações são dados inseridos na simulação. A postagem é opcional.</p></section></div>';
}

function render(focusMain = false) {
  const current = campaign();
  const count = selected().length;
  $('#campaign-switch').innerHTML = state.campaigns.map(item => option(item.id,item.name,current.id)).join('');
  $('#navigation').innerHTML = views.map(([key,label,iconName]) =>
    '<button class="nav-link" type="button" data-action="go" data-view="' + key + '"' +
    (key === view ? ' aria-current="page"' : '') + '>' + icon(iconName) + label +
    (key === 'invites' && count ? '<span class="nav-count" aria-label="' + count + ' creators selecionados">' + count + '</span>' : '') +
    '</button>').join('');
  $('#breadcrumbs').innerHTML = '<span>' + h(current.name) + '</span>' + icon('chevron') +
    '<strong>' + views.find(entry => entry[0] === view)[1] + '</strong>';
  main.innerHTML = ({discover,invites:invitePage,track:trackingPage,report:reportPage})[view]();
  if (focusMain) {
    window.scrollTo({top:0});
    main.focus({preventScroll:true});
  }
}

function openDialog(title, content, options = {}) {
  const {form, id, submit, action} = options;
  const close = '<button class="button icon-only" type="button" data-action="close" aria-label="Fechar janela">' + icon('close') + '</button>';
  const controls = button(form ? 'Cancelar' : 'Fechar', 'close', null) +
    (form ? '<button class="button primary" type="submit">' + h(submit) + '</button>' : action ?? '');
  const body = '<div class="dialog-body">' + content + '</div><div class="dialog-foot">' + controls + '</div>';
  dialog.innerHTML = '<header class="dialog-head"><h2 id="dialog-title">' + h(title) + '</h2>' + close + '</header>' +
    (form ? '<form data-form="' + h(form) + '" data-id="' + h(id) + '">' + body + '</form>' : body);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function creatorProfile(id) {
  const creator = profile(id);
  const result = qualify(creator, campaign());
  const sent = campaign().invites[id];
  const active = selected().includes(id);
  openDialog('Perfil do creator', '<div class="dialog-profile">' + creatorIdentity(creator,'large') + chips(creator) +
    '<p class="handle">Perfil público fictício · temas de conteúdo: ' + h(creator.topics.join(' e ')) + '</p></div>' + creatorFacts(creator) +
    '<section><div class="panel-heading"><h3>Aderência ao briefing</h3>' + scorePill(result.score) + '</div>' +
    '<dl class="fit-breakdown">' + result.evidence.map(item => '<div><dt>' + h(item.label) + '</dt><dd>' +
    item.points + '/' + item.max + '</dd><p>' + h(item.description) + '</p></div>').join('') + '</dl></section>' +
    '<div class="post-example"><strong>Exemplo de publicação simulada</strong><p>“' + h(creator.post) + '”</p></div>', {
      action:sent ? button('Ver convite', 'go', 'message', 'primary', {view:'invites'}) :
        button(active ? 'Remover da seleção' : 'Adicionar à seleção', 'toggle', active ? null : 'plus', 'primary', {id})
    });
}

function campaignForm(edit) {
  const item = edit ? campaign() : {...sample, name:'', company:'', handle:'', reward:'', briefing:'', kind:'produto', network:''};
  const context = '<div class="form-grid">' +
    '<div class="wide">' + input('name','Nome da campanha',item.name,'required maxlength="72" placeholder="Ex. Lançamento de outono"') + '</div>' +
    input('company','Nome da empresa',item.company,'required maxlength="72" placeholder="Ex. Flor de Lima"') +
    input('handle','Perfil social da empresa',item.handle,'required maxlength="52" placeholder="@suaempresa"') +
    field('kind','Formato da parceria',item.kind,[['produto','Envio de produto'],['servico','Serviço ou experiência']]) +
    field('topic','Nicho',item.topic,[['','Todos os nichos'],...topics]) +
    field('city','Cidade ou região',item.city,[['','Todas as cidades'],...cities]) +
    field('network','Rede social',item.network,[['','Todas as redes'],...networks]) +
    '<div class="wide">' + input('reward','Produto ou experiência oferecida',item.reward,'required maxlength="150"') + '</div>' +
    '<label class="field wide"><span>Briefing</span><textarea name="briefing" rows="4" maxlength="6000">' + h(item.briefing) + '</textarea></label></div>' +
    notice('Modelo da campanha: sem cachê e sem garantia de postagem.');
  openDialog(edit ? 'Editar campanha' : 'Nova campanha',context,{form:'campaign',id:edit ? item.id : '',submit:edit ? 'Salvar campanha' : 'Criar campanha'});
}

function messageBox(creator, sender) {
  return '<div class="message-context"><div><small>De</small><strong>' + h(sender) +
    '</strong></div><div><small>Para · ' + creator.network + '</small><strong>' + h(creator.handle) + '</strong></div></div>';
}

function compose(creator) {
  const item = campaign();
  const firstName = creator.name.split(' ')[0];
  const target = item.kind === 'produto' ? 'enviar este produto para você' : 'convidar você para esta experiência';
  const offer = 'Olá, ' + firstName + '! Aqui é a equipe da ' + item.company + '. Gostaríamos de ' + target +
    ' na campanha ' + item.name + ': ' + item.reward +
    '. A parceria é sem cachê e sem obrigação de postar. Você topa?';
  openDialog('Preparar convite', messageBox(creator,item.handle) + '<p>' + inviteScore(creator) + '</p>' +
    '<label class="field"><span>Mensagem do convite</span><textarea name="message" required maxlength="700" rows="5">' +
    h(offer) + '</textarea></label>' + notice('Ao simular o convite, ele será registrado apenas nesta campanha.', 'shield'),
    {form:'invite',id:creator.id,submit:'Simular envio'});
}

function savedMessage(creator, record) {
  openDialog('Convite simulado',messageBox(creator,record.sender) + '<p>' + inviteScore(creator,record) + '</p>' +
    '<div class="post-example"><strong>Mensagem registrada</strong><p>' + h(record.message).replace(/\n/g,'<br>') +
    '</p></div>' + inviteStatus(record));
}

function respond(creator) {
  openDialog('Simular resposta', creatorIdentity(creator,'small') +
    field('response','Resposta da pessoa convidada','accepted',[
      ['accepted','Aceitou'], ['declined','Recusou'], ['no_reply','Sem resposta']
    ]), {form:'response', id:creator.id, submit:'Salvar resposta'});
}

function captureResult(creator, record) {
  const post = record.post;
  openDialog('Resultado da parceria', creatorIdentity(creator,'small') +
    field('state','Resultado',post?.state ?? 'posted',[['posted','Publicação voluntária'],['none','Sem postagem']]) +
    '<div class="form-grid" id="content-metrics">' +
    input('views','Visualizações',post?.views ?? '', 'type="number" min="0" max="1000000000" step="1" placeholder="0"') +
    input('interactions','Interações',post?.interactions ?? '', 'type="number" min="0" max="1000000000" step="1" placeholder="0"') +
    '</div><p>Registre apenas os dados da simulação. A postagem é opcional.</p>',
    {form:'result',id:creator.id,submit:'Salvar resultado'});
  updateResultFields();
}

function updateResultFields() {
  const fields = $('#content-metrics',dialog);
  if (!fields) return;
  fields.hidden = $('select[name="state"]',dialog).value === 'none';
  fields.querySelectorAll('input').forEach(element => { element.disabled = fields.hidden; });
}

function toggleSelection(id) {
  const item = campaign();
  if (!profile(id) || item.invites[id]) return;
  const remove = selected().includes(id);
  item.selected = remove ? item.selected.filter(value => value !== id) : [...item.selected, id];
  if (dialog.open) dialog.close();
  save();
  render();
  const next = main.querySelector('[data-action="toggle"][data-id="' + id + '"]');
  if (next) next.focus({preventScroll:true});
  showToast(remove ? 'Creator removido da seleção.' : 'Creator adicionado à seleção.');
}

function recordFulfillment(id) {
  const record = campaign().invites[id];
  if (record?.response !== 'accepted' || record.fulfillment === 'confirmed') return;
  const next = record.fulfillment ? 'confirmed' : 'started';
  record.fulfillment = next;
  record.fulfillmentAt = new Date().toISOString();
  save();
  render();
  main.querySelector('[data-id="' + id + '"]')?.focus({preventScroll:true});
  showToast(trackingStage(record) + ' na simulação.');
}

function exportReport() {
  const counts = totals();
  const lines = [
    ['Indicador','Total'],['Convites simulados',counts.invites],['Aceites',counts.accepted],
    ['Aguardando resposta',counts.waiting],['Recusados',counts.declined],['Sem resposta',counts.noReply],
    ['Entregas confirmadas',counts.delivered],['Entregas em andamento',counts.underway],
    ['Publicações registradas',counts.posts],['Sem postagem',counts.noPost],
    ['Visualizações informadas',counts.views],['Interações informadas',counts.interactions]
  ];
  const file = new Blob(['\uFEFF' + lines.map(row => row.join(';')).join('\r\n')], {type:'text/csv;charset=utf-8'});
  const link = document.createElement('a');
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = 'creator-match-relatorio.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

await start();

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const {action,id} = control.dataset;
  const creator = id ? profile(id) : undefined;
  const record = id ? campaign().invites[id] : undefined;
  const actions = {
    go:() => {
      if (dialog.open) dialog.close();
      view = control.dataset.view;
      render(true);
    },
    new:() => campaignForm(false),
    edit:() => campaignForm(true),
    profile:() => creatorProfile(id),
    toggle:() => toggleSelection(id),
    close:() => dialog.close(),
    compose:() => { if (selected().includes(id)) compose(creator); },
    message:() => { if (record) savedMessage(creator,record); },
    respond:() => { if (record?.response === 'waiting') respond(creator); },
    fulfill:() => recordFulfillment(id),
    result:() => { if (record?.fulfillment === 'confirmed') captureResult(creator,record); },
    export:exportReport
  };
  actions[action]?.();
});

document.addEventListener('change', event => {
  const element = event.target;
  if (element.id === 'campaign-switch') {
    state.active = element.value;
    sort = 'match';
    view = 'discover';
    save();
    render(true);
  }
  if (element.id === 'sort') {
    sort = element.value;
    render();
    $('#sort').focus({preventScroll:true});
  }
  if (element.name === 'state' && dialog.contains(element)) updateResultFields();
});

function readRequired(form, data, key) {
  const element = form.elements.namedItem(key);
  const value = data.get(key).trim();
  if (value) return value;
  element.setCustomValidity('Preencha este campo.');
  element.reportValidity();
  element.addEventListener('input', () => element.setCustomValidity(''), {once:true});
  return null;
}

document.addEventListener('submit', event => {
  const form = event.target;
  const {form:kind,id} = form.dataset;
  if (!kind) return;
  event.preventDefault();
  const data = new FormData(form);
  let message;
  const item = campaign();
  if (kind === 'filters') {
    const onlyBriefing = event.submitter?.name === 'saveBriefing';
    item.briefing = data.get('briefing').trim();
    if (!onlyBriefing) {
      Object.assign(item, {topic:data.get('topic'),city:data.get('city'),network:data.get('network'),max:Number(data.get('max'))});
    }
    save();
    render();
    $(onlyBriefing ? '#filter-form button[name="saveBriefing"]' : '#filter-form button[name="search"]').focus({preventScroll:true});
    showToast(onlyBriefing ? 'Briefing salvo.' : 'Recomendações atualizadas.');
    return;
  }
  if (kind === 'campaign') {
    const name = readRequired(form,data,'name');
    if (!name) return;
    const company = readRequired(form,data,'company');
    if (!company) return;
    const handle = readRequired(form,data,'handle');
    if (!handle) return;
    const reward = readRequired(form,data,'reward');
    if (!reward) return;
    const change = {
      name, company, handle:handle.startsWith('@') ? handle : '@' + handle, reward, briefing:data.get('briefing').trim(),
      kind:data.get('kind'), topic:data.get('topic'),city:data.get('city'),network:data.get('network')
    };
    if (id) {
      Object.assign(item,change);
      message = 'Campanha atualizada.';
    } else {
      const next = {...change,id:crypto.randomUUID(),max:30000,selected:[],invites:{}};
      state.campaigns.push(next);
      state.active = next.id;
      view = 'discover';
      sort = 'match';
      message = 'Campanha criada.';
    }
  }
  if (kind === 'invite') {
    if (!selected().includes(id)) return;
    const draft = readRequired(form,data,'message');
    if (!draft) return;
    item.invites[id] = {response:'waiting',message:draft,sender:item.handle,kind:item.kind,score:qualify(profile(id),item).score};
    item.selected = item.selected.filter(value => value !== id);
    message = 'Convite simulado registrado.';
  }
  if (kind === 'response') {
    const record = item.invites[id];
    if (record?.response !== 'waiting') return;
    record.response = data.get('response');
    message = 'Resposta simulada registrada.';
  }
  if (kind === 'result') {
    const record = item.invites[id];
    if (record?.fulfillment !== 'confirmed') return;
    record.post = {
      state:data.get('state'),
      views:Number(data.get('views') || 0),
      interactions:Number(data.get('interactions') || 0)
    };
    message = 'Resultado atualizado.';
  }
  dialog.close();
  save();
  render();
  const next = id ? main.querySelector('[data-id="' + id + '"]') : null;
  (next ?? main).focus({preventScroll:true});
  if (message) showToast(message);
});

async function start() {
  let unavailable = false;
  try {
    const response = await fetch(stateUrl, {signal: AbortSignal.timeout(3000)});
    if (response.ok) {
      const saved = await response.json();
      state = saved.estado ?? sampleState();
      serverVersion = saved.versao;
    } else {
      unavailable = response.status !== 401;
    }
  } catch {
    unavailable = true;
  }
  state ??= loadLocalState();
  document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
  render();
  if (unavailable) showToast('Servidor indisponível. Alterações ficam neste navegador.', 'info');
}
