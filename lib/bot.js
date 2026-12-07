'use strict';
const crypto = require('node:crypto');
const { db, agora, lerJson, transacao, evento } = require('./db');
const campanhas = require('./campanhas');
const { dataBR, somarDias } = require('./datas');
const { erro } = require('./http');
const { segredo } = require('./sessao');
const travas = require('./travas');
const perfis = require('./bot-perfis');

const encerrada = c => ['encerrada', 'concluida'].includes(c.status);
function ler(id, usuario) {
  const c = campanhas.ler(id);
  campanhas.conferirDono(c, usuario);
  const conf = db.prepare('SELECT * FROM bot_campanhas WHERE campanha_id=?').get(c.id);
  if (!conf) throw erro(404, 'O bot ainda não foi ativado nesta campanha.');
  return { ...c, ...conf, proximas: lerJson(conf.proximas, []), confirmar_em: somarDias(conf.inicio, 15) };
}
function ativar(id, dados, usuario) {
  const c = campanhas.ler(id);
  campanhas.conferirDono(c, usuario);
  if (c.status !== 'rascunho' || db.prepare('SELECT 1 FROM lista_itens WHERE campanha_id=?').get(c.id)
    || require('./rodada').situacao('busca:' + c.id).rodando) throw erro(409, 'Ative o bot em um briefing antes de iniciar a lista de convites.');
  if (!c.criterios.nichos?.length || !c.meta || c.criterios.seguidores_min > 30000) throw erro(400, 'Salve os nichos, a meta e uma faixa compatível com até 30 mil seguidores no briefing.');
  const oferta = String(dados.oferta || '').trim(), hashtag = String(dados.hashtag || '').trim().normalize('NFC');
  const marcas = perfis.REDES.map(r => perfis.handle(dados[r]));
  if (!marcas.some(Boolean) || perfis.REDES.some((r,i) => dados[r] && !marcas[i]) || !/^#[\p{L}\p{N}_]{1,60}$/u.test(hashtag) || hashtag.toLowerCase() === '#publi')
    throw erro(400, 'Informe o @ da marca em cada rede usada e uma hashtag específica da campanha.');
  if (!perfis.diaValido(dados.inicio) || !['produto', 'visita'].includes(dados.modalidade) || !oferta || oferta.length > 320)
    throw erro(400, 'Informe o início, a modalidade e uma oferta de até 320 caracteres.');
  const assinatura = String(usuario.assinatura || usuario.nome || '').trim();
  const proximas = String(dados.proximas || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 40);
  const validacao = travas.conferirBloco([oferta, c.bloco, c.marca, assinatura].join('\n'));
  if (!validacao.ok) throw erro(400, validacao.bloqueios.join(' '));
  transacao(() => {
    db.prepare(`INSERT INTO bot_campanhas(campanha_id,inicio,modalidade,oferta,instagram,tiktok,hashtag,proximas,assinatura,coleta,automatico,simulado)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(c.id, dados.inicio, dados.modalidade, oferta, ...marcas, hashtag, JSON.stringify(proximas),
      assinatura, +(dados.coleta === true && !dados.simulado), +(dados.automatico === true && !dados.simulado), +(dados.simulado === true));
    db.prepare('UPDATE campanhas SET criado_por=coalesce(criado_por,?) WHERE id=?').run(usuario.id,c.id);
    campanhas.mudarStatus(c.id, 'convidando', usuario.id, 'Bot de campanha ativado');
  });
  return ler(c.id, usuario);
}
function participante(c, id) {
  const p = db.prepare('SELECT * FROM bot_perfis WHERE id=? AND campanha_id=?').get(Number(id), c.id);
  if (!p) throw erro(404, 'Perfil não encontrado nesta campanha.');
  return p;
}
function autorizarContato(c, p, dados, usuario) {
  if (encerrada(c) || perfis.bloqueado(p)) throw erro(409, 'Este contato está encerrado.');
  const origem = String(dados.permissao || '').trim().slice(0, 200);
  if (!origem) throw erro(400, 'Registre onde o criador autorizou este contato.');
  const conversa = String(dados.conversa || p.conversa || '').trim();
  const entrada = dados.entrada_em ? perfis.instante(dados.entrada_em) : (!dados.conversa || conversa === p.conversa ? p.entrada_em : '');
  if (conversa && (!/^[a-z0-9_:.-]{1,160}$/i.test(conversa) || !entrada || entrada > agora()) || (!conversa && dados.entrada_em))
    throw erro(400, 'Informe o ID da conversa e a hora real da última mensagem recebida.');
  const cidade = String(dados.cidade || p.cidade).trim().slice(0, 100);
  const uf = String(dados.uf || p.uf).trim().toUpperCase();
  if (uf && !/^[A-Z]{2}$/.test(uf)) throw erro(400, 'Informe a UF com duas letras.');
  const [nota, motivo] = perfis.avaliar(c, { ...p, cidade, uf }, lerJson(p.nichos, []));
  const pessoa = dados.pessoa && p.estado === 'candidato' ? 'pessoa:' + String(dados.pessoa).trim().slice(0, 100) : p.pessoa;
  db.prepare('UPDATE bot_perfis SET permissao=?,conversa=?,entrada_em=?,cidade=?,uf=?,nota=?,motivo=?,pessoa=? WHERE id=?')
    .run(origem, conversa, entrada, cidade, uf, nota, motivo, pessoa, p.id);
  evento(usuario.id, 'bot_contato', 'campanha', c.id, 'Autorização registrada para @' + p.handle);
}
function vagas(c) {
  const n = db.prepare("SELECT count(*) n FROM bot_perfis WHERE campanha_id=? AND estado IN ('reservado','convidado','aceito')").get(c.id).n;
  return Math.max(0, c.meta - n);
}
function mensagem(perfilId, tipo) {
  db.prepare('INSERT OR IGNORE INTO bot_mensagens(perfil_id,tipo) VALUES(?,?)').run(perfilId, tipo);
}
function organizar(c, quando = agora()) {
  if (encerrada(c)) return;
  const hoje = dataBR(quando);
  transacao(() => {
    const vencidos = db.prepare("SELECT id FROM bot_perfis WHERE campanha_id=? AND estado='convidado' AND responde_ate<=?").all(c.id, hoje);
    for (const p of vencidos) {
      db.prepare("UPDATE bot_perfis SET estado='sem_resposta' WHERE id=?").run(p.id);
      evento(null, 'bot_prazo', 'campanha', c.id, 'Convite ' + p.id + ' encerrou sem resposta');
    }
    if (c.convites_pausados) return;
    // Reordena apenas convites ainda na fila. Uma entrega em trânsito já ocupa a vaga.
    const fixos = db.prepare(`SELECT p.pessoa,p.estado FROM bot_perfis p WHERE p.campanha_id=? AND
      (p.estado NOT IN ('candidato','reservado') OR (p.estado='reservado' AND EXISTS
        (SELECT 1 FROM bot_mensagens m WHERE m.perfil_id=p.id AND m.tipo='convite' AND m.situacao!='pendente')))`).all(c.id);
    const pessoas = new Set(fixos.map(p => p.pessoa));
    const disponiveis = Math.max(0,c.meta - fixos.filter(p => ['reservado','convidado','aceito'].includes(p.estado)).length);
    const fila = db.prepare(`SELECT p.* FROM bot_perfis p WHERE p.campanha_id=? AND p.estado IN ('candidato','reservado') AND p.nota>0
      AND (p.permissao!='' OR (p.rede='instagram' AND EXISTS (SELECT 1 FROM criadores k WHERE k.handle=p.handle AND k.escopo_contato=1)))
      ORDER BY p.nota DESC,p.id`).all(c.id);
    const melhores = new Set();
    for (const p of fila) {
      if (melhores.size >= disponiveis) break;
      if (pessoas.has(p.pessoa) || !perfis.elegivel(p, hoje)) continue;
      melhores.add(p.id);
      pessoas.add(p.pessoa);
    }
    const pendentes = db.prepare(`SELECT p.id FROM bot_perfis p JOIN bot_mensagens m ON m.perfil_id=p.id AND m.tipo='convite'
      WHERE p.campanha_id=? AND p.estado='reservado' AND m.situacao='pendente'`).all(c.id);
    for (const p of pendentes) if (!melhores.has(p.id)) {
      db.prepare("UPDATE bot_perfis SET estado='candidato' WHERE id=?").run(p.id);
      db.prepare("DELETE FROM bot_mensagens WHERE perfil_id=? AND tipo='convite' AND situacao='pendente'").run(p.id);
    }
    for (const id of melhores) {
      db.prepare("UPDATE bot_perfis SET estado='reservado' WHERE id=? AND estado='candidato'").run(id);
      mensagem(id, 'convite');
    }
    if (hoje >= c.confirmar_em) {
      for (const p of db.prepare("SELECT * FROM bot_perfis WHERE campanha_id=? AND estado='aceito' AND autorizado_em IS NULL").all(c.id)) {
        if (!perfis.bloqueado(p)) mensagem(p.id, 'confirmacao');
      }
    }
  });
}
function origemPublica() {
  const env = process.env.BOT_URL_PUBLICA || (process.env.RAILWAY_PUBLIC_DOMAIN ? 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN : '');
  try {
    const u = new URL(env);
    if (u.username || u.password || !(u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname)))) return '';
    return u.origin;
  } catch { return ''; }
}
function assinaturaPortal(id, nonce) { return crypto.createHmac('sha256', segredo()).update('bot-participante:' + id + ':' + nonce).digest('base64url'); }
function caminhoPortal(id) {
  const p = db.prepare('SELECT portal_nonce FROM bot_perfis WHERE id=?').get(id);
  if (!p) throw erro(404,'Participação não encontrada.');
  return '/participar.html#' + id + '.' + assinaturaPortal(id,p.portal_nonce);
}
function abrirPortal(codigo) {
  const m = /^([1-9]\d{0,14})\.([a-zA-Z0-9_-]{43})$/.exec(String(codigo || ''));
  const p = m && db.prepare("SELECT * FROM bot_perfis WHERE id=? AND estado!='candidato'").get(Number(m[1]));
  if (!p || !crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(assinaturaPortal(p.id,p.portal_nonce)))) throw erro(404, 'Link de participação inválido.');
  return { c: ler(p.campanha_id), p };
}
function texto(c, p, tipo) {
  const bloco = [c.oferta, c.bloco].filter(Boolean).join('\n\n');
  const chamada = c.modalidade === 'visita' ? 'uma visita ao estabelecimento' : 'o envio de produto';
  const portal = origemPublica() ? origemPublica() + caminhoPortal(p.id) : '';
  const acao = {
    convite: `Oi, @${p.handle}! A ${c.marca} quer convidar você para ${chamada}, com a oportunidade de dar visibilidade ao seu conteúdo na campanha.\n\n${bloco}\n\nQuer participar?`,
    confirmacao: c.modalidade === 'visita' ? 'Você conseguiu fazer a visita ao estabelecimento? Confirme para receber as orientações de publicação.' : 'O produto da campanha chegou? Confirme o recebimento para liberar a publicação.',
    autorizacao: `A publicação está liberada! Marque @${c[p.rede]} e inclua ${c.hashtag}. Você pode publicar até ${p.conferir_em?.split('-').reverse().join('/')}.`
  }[tipo];
  const t = [acao, portal, travas.FRASE_SAIDA, c.assinatura].filter(Boolean).join('\n\n');
  // O link assinado pode conter sequências aleatórias parecidas com um valor comercial.
  const comercial = [acao, travas.FRASE_SAIDA, c.assinatura].join('\n\n');
  const v = travas.conferir(comercial, { bloco: tipo === 'convite' ? bloco : acao, assinatura: c.assinatura, canal: p.rede, concorrentes: c.criterios.concorrentes });
  if (!v.ok) throw erro(400, v.bloqueios.join(' '));
  if (t.length > (p.rede === 'instagram' ? 1000 : 6000)) throw erro(400, 'A oferta e o bloco do convite excedem o limite de texto da rede.');
  return t;
}
function obterMensagem(c, id) {
  const m = db.prepare('SELECT m.* FROM bot_mensagens m JOIN bot_perfis p ON p.id=m.perfil_id WHERE m.id=? AND p.campanha_id=?').get(Number(id), c.id);
  if (!m) throw erro(404, 'Mensagem não encontrada nesta campanha.');
  return m;
}
function assumir(c, m, canal, quando = agora()) {
  const p = participante(c, m.perfil_id);
  if (encerrada(c) || c.convites_pausados || perfis.bloqueado(p) || !perfis.permissao(p)) throw erro(409, 'O contato está pausado ou indisponível.');
  if (m.tipo === 'convite' && (p.estado !== 'reservado' || !perfis.elegivel(p, dataBR(quando)))) throw erro(409, 'O perfil já não está elegível para o convite.');
  if (m.tipo !== 'convite' && p.estado !== 'aceito') throw erro(409, 'Participação encerrada.');
  const t = texto(c, p, m.tipo);
  const r = db.prepare("UPDATE bot_mensagens SET situacao='conferir',tentativa_em=?,detalhe=? WHERE id=? AND situacao='pendente'").run(quando, canal, m.id);
  if (!r.changes) throw erro(409, 'A mensagem já está em conferência ou foi enviada.');
  return { texto: t, link: c.simulado ? null : p.rede === 'instagram' ? 'https://ig.me/m/' + p.handle : 'https://www.tiktok.com/@' + p.handle, p };
}
function concluirEnvio(c, m, recibo, quando = agora()) {
  transacao(() => {
    const r = db.prepare("UPDATE bot_mensagens SET situacao='enviada', enviado_em=?,recibo=?,detalhe='' WHERE id=? AND situacao='conferir'").run(quando, recibo, m.id);
    if (!r.changes) return;
    if (m.tipo === 'convite') db.prepare(`UPDATE bot_perfis SET estado='convidado',enviado_em=?,responde_ate=? WHERE id=? AND estado='reservado'`)
      .run(quando, somarDias(dataBR(quando), c.criterios.prazo_resposta_dias), m.perfil_id);
    evento(null, 'bot_envio', 'campanha', c.id, m.tipo + ' com envio registrado para o perfil ' + m.perfil_id);
  });
}
function sair(p, usuarioId) {
  const aliases = db.prepare('SELECT DISTINCT rede,handle,pessoa FROM bot_perfis WHERE pessoa=? OR (rede=? AND handle=?)').all(p.pessoa, p.rede, p.handle);
  for (const a of aliases) {
    for (const k of [a.pessoa, a.rede + ':' + a.handle]) db.prepare('INSERT OR IGNORE INTO bot_bloqueios(chave) VALUES(?)').run(k);
    if (a.rede === 'instagram') {
      const antigo = db.prepare('SELECT id FROM criadores WHERE handle=?').get(a.handle);
      if (antigo) require('./criadores').naoContatar(antigo.id, usuarioId, 'saída pelo bot de campanhas');
    }
  }
  db.prepare(`UPDATE bot_mensagens SET situacao='cancelada' WHERE situacao IN ('pendente','conferir') AND perfil_id IN
    (SELECT id FROM bot_perfis WHERE pessoa IN (SELECT chave FROM bot_bloqueios) OR rede||':'||handle IN (SELECT chave FROM bot_bloqueios))`).run();
  db.prepare(`UPDATE bot_perfis SET estado='saiu' WHERE estado IN ('reservado','convidado','aceito') AND
    (pessoa IN (SELECT chave FROM bot_bloqueios) OR rede||':'||handle IN (SELECT chave FROM bot_bloqueios))`).run();
}
function agir(c, id, acao, usuarioId, quando = agora()) {
  let p = participante(c, id);
  const hoje = dataBR(quando);
  if (acao !== 'sair' && (encerrada(c) || perfis.bloqueado(p))) throw erro(409, 'Participação encerrada.');
  if (['aceitar','recusar'].includes(acao) && p.estado === 'reservado') {
    // Quem recebeu o link comprova que uma mensagem em conferência chegou à pessoa.
    const m = db.prepare("SELECT * FROM bot_mensagens WHERE perfil_id=? AND tipo='convite' AND situacao='conferir'").get(id);
    if (m && usuarioId == null) { concluirEnvio(c, m, 'resposta pelo link', m.tentativa_em); p = participante(c, id); }
  }
  transacao(() => {
    if (acao === 'sair') {
      if (c.simulado) {
        db.prepare('INSERT OR IGNORE INTO bot_bloqueios(chave) VALUES(?)').run('demo:' + c.id + ':' + p.pessoa);
        db.prepare("UPDATE bot_perfis SET estado='saiu' WHERE id=? AND estado!='candidato'").run(p.id);
        db.prepare("UPDATE bot_mensagens SET situacao='cancelada' WHERE perfil_id=? AND situacao IN ('pendente','conferir')").run(p.id);
      } else sair(p, usuarioId);
    }
    else if (['aceitar','recusar'].includes(acao)) {
      const novo = acao === 'aceitar' ? 'aceito' : 'recusado';
      if (p.estado === novo) return;
      if (p.estado !== 'convidado' || hoje >= p.responde_ate) throw erro(409, 'Este convite já encerrou o prazo de resposta.');
      db.prepare('UPDATE bot_perfis SET estado=?,aceito_em=? WHERE id=?').run(novo, novo === 'aceito' ? quando : null, id);
    } else {
      if (p.estado !== 'aceito') throw erro(409, 'É preciso aceitar o convite primeiro.');
      if (acao === 'logistica' && usuarioId != null) db.prepare('UPDATE bot_perfis SET logistica_em=coalesce(logistica_em,?) WHERE id=?').run(quando, id);
      else if (acao === 'confirmar' || acao === 'pendencia') {
        if (hoje < c.confirmar_em) throw erro(409, 'A confirmação abre em ' + c.confirmar_em + '.');
        if (p.autorizado_em) return;
        if (acao === 'pendencia') db.prepare('UPDATE bot_perfis SET pendencia_em=? WHERE id=?').run(quando, id);
        else {
          db.prepare('UPDATE bot_perfis SET autorizado_em=?, conferir_em=? WHERE id=?').run(quando, somarDias(hoje, 15), id);
          db.prepare("UPDATE bot_mensagens SET situacao='cancelada' WHERE perfil_id=? AND tipo='confirmacao' AND situacao IN ('pendente','conferir')").run(id);
          mensagem(id, 'autorizacao');
        }
      } else throw erro(400, 'Ação de participação inválida.');
    }
    evento(usuarioId, 'bot_participacao', 'campanha', c.id, '@' + p.handle + ' · ' + acao);
  });
  organizar(c, quando);
}
module.exports = { ler, ativar, encerrada, participante, autorizarContato, vagas, organizar, origemPublica, caminhoPortal, abrirPortal,
  texto, obterMensagem, assumir, concluirEnvio, agir };
