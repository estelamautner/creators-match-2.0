'use strict';
// Campanhas: o pedido de uma marca, com critérios, meta, bloco fixo e o
// caminho até a lista aprovada e os convites.
//
// A unidade de trabalho do Creator Match é a campanha (na origem era o
// alvo). Por isso a tela inicial do vendedor é a lista das campanhas dele,
// cada uma com o próximo passo.

const { db, agora, lerJson, evento, eventosDe, atualizar } = require('./db');
const { validarCriterios } = require('./briefing');
const { erro } = require('./http');

const STATUS = ['rascunho', 'buscando', 'em_aprovacao', 'convidando', 'concluida', 'encerrada'];

function ler(id) {
  const c = db.prepare('SELECT * FROM campanhas WHERE id = ?').get(Number(id));
  if (!c) throw erro(404, 'Campanha não encontrada.');
  return { ...c, criterios: lerJson(c.criterios, {}), resumo_busca: lerJson(c.resumo_busca, {}) };
}

function criar(dados, usuario) {
  const marca = String(dados.marca || '').trim();
  if (!marca) throw erro(400, 'Falta a marca.');
  const criterios = dados.criterios ? validarCriterios(dados.criterios) : {};
  const ts = agora();
  const id = Number(db.prepare(`INSERT INTO campanhas (marca, titulo, briefing, criterios, bloco, meta, criado_por, criado_em, atualizado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(marca, String(dados.titulo || '').trim(), String(dados.briefing || ''),
    JSON.stringify(criterios), String(dados.bloco || '').trim(), criterios.quantidade || 0, usuario ? usuario.id : null, ts, ts).lastInsertRowid);
  evento(usuario ? usuario.id : null, 'campanha', 'campanha', id, 'criada em rascunho');
  return id;
}

/** O vendedor só mexe nas campanhas dele; gestor e admin, em todas. */
function conferirDono(c, usuario) {
  if (!usuario || usuario.papel !== 'vendedor') return;
  if (c.criado_por && c.criado_por !== usuario.id) throw erro(403, 'Esta campanha é de outro vendedor.');
}

function editar(id, dados, usuario) {
  const c = ler(id);
  conferirDono(c, usuario);
  const campos = {};
  for (const k of ['marca', 'titulo', 'briefing']) if (dados[k] !== undefined) campos[k] = String(dados[k]).trim();
  if (dados.criterios !== undefined) {
    const crit = validarCriterios(dados.criterios);
    campos.criterios = JSON.stringify(crit);
    campos.meta = crit.quantidade;
  }
  if (dados.bloco !== undefined) {
    const bloco = String(dados.bloco).trim();
    const travas = require('./travas');
    const v = travas.conferirBloco(bloco);
    if (!v.ok) throw erro(400, 'O bloco tem problema: ' + v.bloqueios.join(' '), v);
    campos.bloco = bloco;
  }
  if (dados.valor_contrato !== undefined) {
    const v = Number(dados.valor_contrato);
    if (!(v >= 0)) throw erro(400, 'Valor de contrato inválido.');
    campos.valor_contrato = v;
    campos.contrato_fechado_em = v > 0 ? (dados.contrato_fechado_em || c.contrato_fechado_em || require('./datas').dataBR()) : '';
  }
  if (dados.convites_pausados !== undefined) campos.convites_pausados = dados.convites_pausados ? 1 : 0;
  if (dados.status !== undefined) {
    if (!['encerrada', 'concluida', 'rascunho'].includes(dados.status)) throw erro(400, 'Esse status muda sozinho, pelo andamento da campanha.');
    campos.status = dados.status;
  }
  atualizar('campanhas', c.id, campos, ['marca', 'titulo', 'briefing', 'criterios', 'meta', 'bloco', 'valor_contrato', 'contrato_fechado_em', 'status', 'convites_pausados']);
  if (dados.criterios && db.prepare('SELECT 1 FROM bot_campanhas WHERE campanha_id=?').get(c.id)) {
    const bot = require('./bot'), perfis = require('./bot-perfis'), atual = bot.ler(c.id, usuario);
    const gravar = db.prepare('UPDATE bot_perfis SET nota=?,motivo=? WHERE id=?');
    for (const p of db.prepare("SELECT * FROM bot_perfis WHERE campanha_id=? AND estado IN ('candidato','reservado')").all(c.id)) {
      gravar.run(...perfis.avaliar(atual, p, lerJson(p.nichos, [])), p.id);
    }
    bot.organizar(atual);
  }
  const mudou = Object.keys(campos);
  if (mudou.length) evento(usuario ? usuario.id : null, 'editado', 'campanha', c.id, mudou.join(', '));
  return ler(c.id);
}

function mudarStatus(id, status, usuarioId, texto) {
  if (!STATUS.includes(status)) throw new Error('status desconhecido: ' + status);
  db.prepare('UPDATE campanhas SET status = ?, atualizado_em = ? WHERE id = ?').run(status, agora(), Number(id));
  evento(usuarioId, 'status', 'campanha', id, texto || status);
}

/** Números da campanha e o próximo clique, para a fila do vendedor. */
function contagens(id) {
  if (db.prepare('SELECT 1 FROM bot_campanhas WHERE campanha_id=?').get(id)) {
    const grupos = db.prepare('SELECT estado,count(*) AS n FROM bot_perfis WHERE campanha_id=? GROUP BY estado').all(id);
    const n = Object.fromEntries(grupos.map(x => [x.estado, x.n]));
    return { bot: true, lista: {}, aprovados_sem_convite: 0,
      convites: { preparado: n.reservado || 0, enviado: n.convidado || 0, aceitou: n.aceito || 0, recusou: n.recusado || 0, sem_resposta: n.sem_resposta || 0 } };
  }
  const l = db.prepare(`SELECT decisao, count(*) AS n FROM lista_itens WHERE campanha_id = ? AND frescor != 'mudou' GROUP BY decisao`).all(id);
  const cv = db.prepare('SELECT status, count(*) AS n FROM convites WHERE campanha_id = ? GROUP BY status').all(id);
  const lista = Object.fromEntries(l.map(x => [x.decisao, x.n]));
  const convites = Object.fromEntries(cv.map(x => [x.status, x.n]));
  const aprovadosSemConvite = db.prepare(`SELECT count(*) AS n FROM lista_itens i WHERE i.campanha_id = ? AND i.decisao = 'aprovado'
    AND NOT EXISTS (SELECT 1 FROM convites c WHERE c.campanha_id = i.campanha_id AND c.criador_id = i.criador_id)`).get(id).n;
  return { lista, convites, aprovados_sem_convite: aprovadosSemConvite };
}

function proximoPasso(c, n) {
  if (n.bot) return { passo: 'bot', texto: ['concluida', 'encerrada'].includes(c.status) ? 'Ver relatório da campanha' : 'Acompanhar bot da campanha' };
  if (c.status === 'encerrada' || c.status === 'concluida') return { passo: 'nenhum', texto: c.status === 'concluida' ? 'Concluída' : 'Encerrada' };
  if (!c.criterios.nichos || !c.criterios.nichos.length) return { passo: 'criterios', texto: 'Definir os critérios' };
  if (!c.bloco) return { passo: 'bloco', texto: 'Escrever o bloco do convite' };
  if (c.status === 'rascunho') return { passo: 'buscar', texto: 'Buscar nomes' };
  if (c.status === 'buscando') return { passo: 'aguardar', texto: 'Buscando nomes' };
  const pend = (n.lista.pendente || 0) + (n.lista.escalado || 0);
  if (pend) return { passo: 'aprovar', texto: `Decidir ${pend} nome(s)` };
  if (n.aprovados_sem_convite) return { passo: 'preparar', texto: `Preparar ${n.aprovados_sem_convite} convite(s)` };
  const enviar = (n.convites.preparado || 0) + (n.convites.aberto || 0);
  if (enviar && c.convites_pausados) return { passo: 'pausado', texto: 'Convites pausados' };
  if (enviar) return { passo: 'enviar', texto: `Enviar ${enviar} convite(s)` };
  const aguardando = n.convites.enviado || 0;
  const aceitos = n.convites.aceitou || 0;
  if (aceitos >= c.meta && c.meta) return { passo: 'fechar', texto: 'Meta de aceites batida' };
  if (aguardando) return { passo: 'aguardar_respostas', texto: `${aguardando} aguardando resposta` };
  return { passo: 'repor', texto: `Faltam ${Math.max(0, c.meta - aceitos)} aceite(s): pedir mais nomes` };
}

function listar(usuario) {
  const onde = usuario && usuario.papel === 'vendedor' ? 'WHERE criado_por = ?' : '';
  const args = onde ? [usuario.id] : [];
  return db.prepare(`SELECT * FROM campanhas ${onde} ORDER BY CASE WHEN status IN ('encerrada', 'concluida') THEN 1 ELSE 0 END, atualizado_em DESC`).all(...args)
    .map(c => {
      const camp = { ...c, criterios: lerJson(c.criterios, {}), resumo_busca: lerJson(c.resumo_busca, {}) };
      const n = contagens(c.id);
      return { ...camp, contagens: n, proximo: proximoPasso(camp, n) };
    });
}

function detalhe(id, usuario) {
  const c = ler(id);
  conferirDono(c, usuario);
  const n = contagens(c.id);
  return { campanha: { ...c, contagens: n, proximo: proximoPasso(c, n) }, eventos: eventosDe('campanha', c.id) };
}

/** Cria a campanha de exemplo do brief, uma vez, quando a semente está na base. */
function criarExemplo(usuarioId = null) {
  const { CAMPANHA_EXEMPLO } = require('./semente');
  if (db.prepare('SELECT 1 FROM campanhas WHERE marca = ? AND titulo = ?').get(CAMPANHA_EXEMPLO.marca, CAMPANHA_EXEMPLO.titulo)) return null;
  return criar(CAMPANHA_EXEMPLO, usuarioId ? { id: usuarioId } : null);
}

module.exports = { STATUS, ler, criar, editar, mudarStatus, listar, detalhe, contagens, proximoPasso, conferirDono, criarExemplo };
