'use strict';
const bot = require('../lib/bot');
const perfis = require('../lib/bot-perfis');
const redes = require('../lib/bot-redes');
const rotina = require('../lib/bot-rotina');
const resultado = require('../lib/bot-relatorio');
const { db, lerJson, agora, estadoLer, evento, transacao } = require('../lib/db');
const { erro } = require('../lib/http');
const { dataBR } = require('../lib/datas');

function daCampanha(fn, opcoes = {}) {
  return { ...opcoes, fn: ctx => fn(bot.ler(ctx.corpo?.id || ctx.url.searchParams.get('id'), ctx.usuario), ctx) };
}
function editavel(c) { if (bot.encerrada(c)) throw erro(409, 'Esta campanha está encerrada.'); }
function situacao(c, { url }) {
  const pagina = Math.max(1, Math.floor(Number(url.searchParams.get('pagina'))) || 1);
  const linhas = db.prepare(`SELECT * FROM bot_perfis WHERE campanha_id=? AND estado='candidato' ORDER BY nota DESC,id LIMIT 40 OFFSET ?`).all(c.id, (pagina - 1) * 40);
  const contatos = db.prepare(`SELECT p.id,p.handle,p.rede,p.estado,p.nota,p.motivo,p.logistica_em,p.pendencia_em,p.autorizado_em,p.conferir_em,p.responde_ate,p.cobertura,p.checado_em
    FROM bot_perfis p WHERE p.campanha_id=? AND p.estado!='candidato' ORDER BY p.id`).all(c.id);
  const fila = db.prepare(`SELECT m.id,m.tipo,m.situacao,m.detalhe,p.id AS perfil_id,p.handle,p.rede,p.nota,p.motivo FROM bot_mensagens m JOIN bot_perfis p ON p.id=m.perfil_id
    WHERE p.campanha_id=? AND m.situacao IN ('pendente','conferir') ORDER BY m.id`).all(c.id);
  return { config: { inicio: c.inicio, modalidade: c.modalidade, oferta: c.oferta, hashtag: c.hashtag, confirmar_em: c.confirmar_em, simulado: !!c.simulado,
    instagram: c.instagram, tiktok: c.tiktok, coleta: !!c.coleta, automatico: !!c.automatico, conexao: !!process.env.MODASH_TOKEN,
    canais: perfis.REDES.filter(r => redes.conta(c, r)), portal: !!bot.origemPublica(), limite_leituras: redes.limiteLeituras(), proximas: c.proximas },
    pagina, total: db.prepare("SELECT count(*) n FROM bot_perfis WHERE campanha_id=? AND estado='candidato'").get(c.id).n,
    candidatos: linhas.map(p => ({ id: p.id, rede: p.rede, handle: p.handle, seguidores: p.seguidores, cidade: p.cidade, uf: p.uf, prova: p.prova,
      nichos: lerJson(p.nichos, []), nota: p.nota, motivo: p.motivo, permissao: perfis.permissao(p), bloqueado: perfis.bloqueado(p), lido_em: p.lido_em })),
    links: resultado.aguardandoConferencia(c.id), contatos: contatos.map(p => ({ ...p, caminho_portal: p.estado !== 'reservado' && p.estado !== 'saiu' ? bot.caminhoPortal(p.id) : '' })), fila, vagas: bot.vagas(c), resumo: resultado.resumir(c), leitura: lerJson(estadoLer('bot:leitura:' + c.id), {}) };
}
function exemplo(c) {
  if (!c.simulado) throw erro(409, 'Os exemplos pertencem às campanhas de demonstração.');
  const nicho = require('../lib/taxonomia').POR_ID.get(c.criterios.nichos[0]), redesAtivas = perfis.REDES.filter(r => c[r]);
  const seguidores = Math.min(c.criterios.seguidores_max, 30000, Math.max(3500, c.criterios.seguidores_min));
  for (let i = 0; i < Math.min(c.meta + 2, 12); i++) {
    const rede = redesAtivas[i % redesAtivas.length], h = 'cm_exemplo_' + (i + 1), base = 'https://www.tiktok.com/@' + h + '/video/';
    const posts = [1, 2].map(n => ({ legenda: nicho.palavras.slice(0, 3).join(' ') + (n === 1 ? ' #publi' : ''),
      url: rede === 'instagram' ? 'https://www.instagram.com/p/CMexemplo' + i + n + '/' : base + (1000 + i * 2 + n), publicado_em: '2020-01-01' }));
    const id = perfis.gravar(c, { rede, handle: h, publico: true, seguidores, posts, cidade: (i % 2 ? c.proximas[0] : c.criterios.cidades[0]) || '' }, 'Exemplo fictício');
    if (id) db.prepare("UPDATE bot_perfis SET permissao='Simulação' WHERE id=?").run(id);
  }
}
function portal({ corpo }) {
  const { c, p } = bot.abrirPortal(corpo.codigo);
  if (corpo.acao === 'informar_post') { editavel(c); if (perfis.bloqueado(p)) throw erro(409,'Participação encerrada.'); transacao(() => resultado.indicar(c,p,corpo)); }
  else if (corpo.acao) bot.agir(c, p.id, corpo.acao, null);
  const atual = bot.participante(c, p.id);
  return { marca: c.marca, titulo: c.titulo, oferta: c.oferta, bloco: c.bloco, modalidade: c.modalidade, handle: p.handle, rede: p.rede, marca_rede: c[p.rede],
    hashtag: c.hashtag, estado: perfis.bloqueado(atual) ? 'saiu' : atual.estado, encerrada: bot.encerrada(c), simulado: !!c.simulado, confirmar_em: c.confirmar_em, hoje: dataBR(),
    autorizado_em: atual.autorizado_em, conferir_em: atual.conferir_em, responde_ate: atual.responde_ate, pendencia_em: atual.pendencia_em,
    links: db.prepare('SELECT url FROM bot_links_criador WHERE perfil_id=? ORDER BY informado_em').all(p.id).map(l => l.url) };
}
module.exports = {
  'POST /api/bot/ativar': { fn: ({ corpo, usuario }) => { bot.ativar(corpo.id, corpo, usuario); return { ok: true }; } },
  'GET /api/bot': daCampanha(situacao),
  'POST /api/bot/perfis': daCampanha((c, { corpo, usuario }) => {
    editavel(c);
    if (!Array.isArray(corpo.perfis) || !corpo.perfis.length || corpo.perfis.length > 200) throw erro(400, 'Envie de 1 a 200 perfis por importação.');
    const ids = transacao(() => corpo.perfis.map(p => perfis.gravar(c, p, 'Conferência de ' + usuario.nome)).filter(Boolean));
    evento(usuario.id, 'bot_leitura', 'campanha', c.id, ids.length + ' perfis com evidência registrados');
    bot.organizar(c);
    return { registrados: ids.length };
  }, { trava: true }),
  'POST /api/bot/exemplo': daCampanha(c => { editavel(c); transacao(() => exemplo(c)); bot.organizar(c); return { ok: true }; }),
  'POST /api/bot/contato': daCampanha((c, { corpo, usuario }) => {
    bot.autorizarContato(c, bot.participante(c, corpo.perfil_id), corpo, usuario);
    bot.organizar(c);
    return { ok: true };
  }),
  'POST /api/bot/rodar': daCampanha(c => rotina.rodar(c.id), { trava: true }),
  'POST /api/bot/integracoes': daCampanha((c, { corpo, usuario }) => {
    editavel(c);
    if (c.simulado) throw erro(409, 'Campanha de demonstração.');
    db.prepare('UPDATE bot_campanhas SET coleta=?,automatico=? WHERE campanha_id=?').run(+(corpo.coleta === true), +(corpo.automatico === true), c.id);
    evento(usuario.id, 'bot_configuracao', 'campanha', c.id, 'Opções de coleta e envio atualizadas');
    return { ok: true };
  }),
  'POST /api/bot/mensagem': daCampanha((c, { corpo, usuario }) => {
    const m = bot.obterMensagem(c, corpo.mensagem_id);
    if (corpo.acao === 'abrir') {
      const r = bot.assumir(c, m, 'manual');
      return { texto: r.texto, link: r.link, caminho_portal: bot.caminhoPortal(r.p.id) };
    }
    if (corpo.acao === 'rever' && m.situacao === 'conferir') {
      const p = bot.participante(c, m.perfil_id);
      if (perfis.bloqueado(p) || !perfis.permissao(p) || c.convites_pausados || bot.encerrada(c)) throw erro(409, 'Contato indisponível.');
      return { texto: bot.texto(c, p, m.tipo), caminho_portal: bot.caminhoPortal(p.id) };
    }
    if (m.situacao !== 'conferir') throw erro(409, 'Confira a mensagem já aberta antes de registrar o resultado.');
    if (m.detalhe === 'API' && Date.now() - Date.parse(m.tentativa_em) < 15000) throw erro(409, 'Aguarde a resposta da rede.');
    if (corpo.acao === 'enviada') bot.concluirEnvio(c, m, 'Conferido por ' + usuario.nome, m.tentativa_em);
    else if (corpo.acao === 'nao_enviada') db.prepare("UPDATE bot_mensagens SET situacao='pendente',detalhe='Envio manual solicitado' WHERE id=?").run(m.id);
    else throw erro(400, 'Ação de mensagem inválida.');
    return { ok: true };
  }),
  'POST /api/bot/participacao': daCampanha((c, { corpo, usuario }) => {
    bot.agir(c, Number(corpo.perfil_id), corpo.acao, usuario.id);
    return { ok: true };
  }),
  'POST /api/bot/post': daCampanha((c, { corpo, usuario }) => {
    const p = bot.participante(c, corpo.perfil_id);
    if (corpo.autoria_conferida !== true) throw erro(400, 'Confira na rede se o conteúdo pertence ao participante.');
    resultado.registrar(c, p, corpo, 'Conferência de ' + usuario.nome);
    evento(usuario.id, 'bot_post', 'campanha', c.id, 'Conteúdo conferido de @' + p.handle);
    return { ok: true };
  }),
  'GET /api/bot/relatorio.xlsx': daCampanha((c, { res }) => {
    const dados = resultado.planilha(c);
    res.writeHead(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="campanha-' + c.id + '-resultados.xlsx"' });
    res.end(dados);
  }),
  'POST /api/participar': { publica: true, fn: portal }
};
