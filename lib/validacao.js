'use strict';
// Validação humana: o vendedor decide cada nome antes de qualquer convite.
//
//   Aprovar    o nome segue para o convite.
//   Corrigir   o nome está errado, e o motivo diz por quê. Correção de nicho
//              vira rótulo humano na base, que a classificação nunca
//              sobrescreve: o erro não volta na próxima campanha.
//   Escalar    a decisão vai para um gestor, com o motivo.
//   Descartar  o nome sai desta campanha sem mexer na base.
//
// Toda decisão vira evento com usuário e hora (o brief pede o registro). A
// IA não é responsável por um match ruim; quem aprova é, e o registro mostra
// quem foi.

const { db, agora, evento, eventosDe } = require('./db');
const campanhas = require('./campanhas');
const classificador = require('./classificador');
const taxonomia = require('./taxonomia');
const { erro } = require('./http');

const DECISOES = ['aprovado', 'corrigido', 'escalado', 'descartado'];
const CAMPOS_CORRECAO = ['nicho', 'frescor', 'outro'];

function decidir(itemId, dados, usuario) {
  const i = db.prepare(`SELECT i.*, c.handle FROM lista_itens i JOIN criadores c ON c.id = i.criador_id WHERE i.id = ?`).get(Number(itemId));
  if (!i) throw erro(404, 'Nome não encontrado na lista.');
  const camp = campanhas.ler(i.campanha_id);
  // Quem recebeu o escalonamento decide, mesmo que a campanha seja de outro vendedor.
  if (!(i.decisao === 'escalado' && i.escalado_para === usuario.id)) campanhas.conferirDono(camp, usuario);
  const decisao = String(dados.decisao || '');
  if (!DECISOES.includes(decisao)) throw erro(400, 'Decisão inválida: use aprovado, corrigido, escalado ou descartado.');
  const motivo = String(dados.motivo || '').trim().slice(0, 500);
  const convite = db.prepare('SELECT status FROM convites WHERE campanha_id = ? AND criador_id = ?').get(i.campanha_id, i.criador_id);
  if (convite && ['enviado', 'aceitou', 'recusou'].includes(convite.status)) throw erro(409, 'O convite deste nome já saiu: a decisão não muda mais.');
  if (i.frescor === 'mudou' && decisao === 'aprovado' && !motivo) throw erro(400, 'Este nome foi barrado porque mudou de assunto. Para aprovar mesmo assim, escreva o motivo.');

  let escaladoPara = null;
  if (decisao === 'corrigido') {
    if (!motivo) throw erro(400, 'Para corrigir, escreva o que está errado.');
    const campo = CAMPOS_CORRECAO.includes(dados.campo) ? dados.campo : 'outro';
    if (campo === 'nicho') {
      // O nicho da campanha não é o desta pessoa: vira "não é" na base.
      for (const n of camp.criterios.nichos) if (n !== dados.nicho_correto) classificador.rotuloHumano(i.criador_id, n, false, usuario.id, motivo);
      if (dados.nicho_correto) {
        if (!taxonomia.existe(dados.nicho_correto)) throw erro(400, 'Nicho correto fora da taxonomia.');
        classificador.rotuloHumano(i.criador_id, dados.nicho_correto, true, usuario.id, motivo);
      }
    }
  }
  if (decisao === 'escalado') {
    if (!motivo) throw erro(400, 'Para escalar, escreva o motivo.');
    const g = db.prepare("SELECT id, nome FROM usuarios WHERE id = ? AND ativo = 1 AND papel IN ('gestor', 'admin')").get(Number(dados.para));
    if (!g) throw erro(400, 'Escolha um gestor para receber o escalonamento.');
    escaladoPara = g.id;
  }

  db.prepare('UPDATE lista_itens SET decisao = ?, motivo = ?, escalado_para = ?, decidido_por = ?, decidido_em = ? WHERE id = ?')
    .run(decisao, motivo, escaladoPara, usuario.id, agora(), i.id);
  const texto = `@${i.handle}: ${decisao}` + (dados.campo && decisao === 'corrigido' ? ` (${dados.campo})` : '') + (motivo ? `: ${motivo}` : '');
  evento(usuario.id, 'decisao', 'campanha', i.campanha_id, texto);
  evento(usuario.id, 'decisao', 'criador', i.criador_id, `campanha ${camp.marca}: ${decisao}` + (motivo ? `: ${motivo}` : ''));

  // Lista inteira decidida, com ao menos um aprovado: marca a hora (o painel
  // de impacto mede o tempo até a lista aprovada).
  const abertos = db.prepare("SELECT count(*) AS n FROM lista_itens WHERE campanha_id = ? AND decisao IN ('pendente', 'escalado')").get(i.campanha_id).n;
  const aprovados = db.prepare("SELECT count(*) AS n FROM lista_itens WHERE campanha_id = ? AND decisao = 'aprovado'").get(i.campanha_id).n;
  if (!abertos && aprovados && !camp.lista_aprovada_em) db.prepare('UPDATE campanhas SET lista_aprovada_em = ? WHERE id = ?').run(agora(), i.campanha_id);
  if (aprovados && ['em_aprovacao', 'rascunho'].includes(camp.status)) campanhas.mudarStatus(i.campanha_id, 'convidando', usuario.id, 'primeiro nome aprovado');
  return db.prepare('SELECT * FROM lista_itens WHERE id = ?').get(i.id);
}

function escaladosPara(usuarioId) {
  return db.prepare(`SELECT i.id, i.campanha_id, i.motivo, i.decidido_em, c.handle, c.nome, k.marca, k.titulo, u.nome AS de
    FROM lista_itens i JOIN criadores c ON c.id = i.criador_id JOIN campanhas k ON k.id = i.campanha_id
    LEFT JOIN usuarios u ON u.id = i.decidido_por
    WHERE i.decisao = 'escalado' AND i.escalado_para = ? ORDER BY i.decidido_em`).all(Number(usuarioId));
}

const historico = campanhaId => eventosDe('campanha', campanhaId, 200).filter(e => e.tipo === 'decisao');

/** Vagas que ainda faltam: a meta menos aprovados e pendentes. */
function vagasAbertas(campanhaId) {
  const c = campanhas.ler(campanhaId);
  const ocupadas = db.prepare(`SELECT count(*) AS n FROM lista_itens WHERE campanha_id = ? AND decisao IN ('aprovado', 'pendente', 'escalado')
    AND criador_id NOT IN (SELECT criador_id FROM convites WHERE campanha_id = ? AND status IN ('recusou', 'sem_resposta', 'encerrado'))`).get(c.id, c.id).n;
  return Math.max(0, c.meta - ocupadas);
}

module.exports = { DECISOES, decidir, escaladosPara, historico, vagasAbertas };
