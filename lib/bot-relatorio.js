'use strict';
const { db, agora } = require('./db');
const { erro } = require('./http');
const { dataBR } = require('./datas');
const { urlPost, contem, inteiro, instante } = require('./bot-perfis');
const { gerar } = require('./xlsx');

const METRICAS = ['curtidas', 'comentarios', 'compartilhamentos', 'salvos', 'visualizacoes', 'alcance'];
const FONTE_CRIADOR = 'Insights informados pelo criador';
function indicar(c, p, dados) {
  if (p.estado !== 'aceito' || !p.autorizado_em) throw erro(409, 'Aguarde a liberação da publicação.');
  const url = urlPost(p.rede, dados.url, p.handle);
  if (!url) throw erro(400, 'Informe o link completo de um conteúdo da sua rede.');
  const alcance = inteiro(dados.alcance);
  if (dados.alcance != null && dados.alcance !== '' && alcance == null) throw erro(400, 'Informe um alcance inteiro ou deixe em branco.');
  const anterior = db.prepare('SELECT 1 FROM bot_links_criador WHERE perfil_id=? AND url=?').get(p.id,url);
  if (!anterior && db.prepare('SELECT count(*) n FROM bot_links_criador WHERE perfil_id=?').get(p.id).n >= 30) throw erro(400, 'O limite é de 30 links por participante.');
  const quando = agora();
  db.prepare(`INSERT INTO bot_links_criador(perfil_id,url,alcance,informado_em) VALUES(?,?,?,?)
    ON CONFLICT(perfil_id,url) DO UPDATE SET alcance=coalesce(excluded.alcance,alcance), informado_em=excluded.informado_em`).run(p.id,url,alcance,quando);
  if (!anterior && !db.prepare('SELECT 1 FROM bot_publicacoes WHERE perfil_id=? AND url=?').get(p.id,url))
    db.prepare('UPDATE bot_perfis SET checado_em=NULL,cobertura=? WHERE id=?').run('link pendente',p.id);
  if (alcance != null) db.prepare(`UPDATE bot_publicacoes SET alcance=?,fonte_alcance=?,medido_em=? WHERE perfil_id=? AND url=?
    AND (fonte_alcance IS NULL OR fonte_alcance=?)`).run(alcance,FONTE_CRIADOR,quando,p.id,url,FONTE_CRIADOR);
}
function aguardandoConferencia(id) {
  return db.prepare(`SELECT l.*,p.handle,p.rede FROM bot_links_criador l JOIN bot_perfis p ON p.id=l.perfil_id WHERE p.campanha_id=?
    AND NOT EXISTS (SELECT 1 FROM bot_publicacoes s WHERE s.perfil_id=l.perfil_id AND s.url=l.url) ORDER BY l.informado_em`).all(id);
}
function registrar(c, p, post, fonte, quando = agora()) {
  if (!p.autorizado_em || p.estado !== 'aceito') throw erro(409, 'Falta a confirmação do recebimento ou da visita.');
  const data = instante(post.publicado_em);
  const url = urlPost(p.rede, post.url, p.handle);
  if (!url || !data || data < p.autorizado_em || data > quando || dataBR(data) > p.conferir_em)
    throw erro(400, 'Confira o link, a autoria e a data. O conteúdo precisa estar na janela de publicação autorizada.');
  const legenda = String(post.legenda || '').slice(0, 5000);
  const marca = c[p.rede];
  if (!contem(legenda, c.hashtag) || !(contem(legenda, '@' + marca) || (Array.isArray(post.mencoes) && post.mencoes.includes(marca))))
    throw erro(400, 'O conteúdo precisa marcar o perfil da marca e conter a hashtag exata da campanha.');
  const valores = METRICAS.map(k => {
    if (post[k] == null || post[k] === '') return null;
    const n = inteiro(post[k]);
    if (n === null) throw erro(400, 'Métrica inválida em ' + k + '.');
    return n;
  });
  let fonteAlcance = String(post.fonte_alcance || '').trim().slice(0, 200);
  if (valores[5] != null && !fonteAlcance) throw erro(400, 'Informe a origem do alcance, como os Insights enviados pelo criador.');
  if (valores[5] == null) {
    const indicado = db.prepare(`SELECT l.alcance FROM bot_links_criador l WHERE l.perfil_id=? AND l.url=?
      AND NOT EXISTS (SELECT 1 FROM bot_publicacoes s WHERE s.perfil_id=l.perfil_id AND s.url=l.url AND s.alcance IS NOT NULL)`).get(p.id,url);
    if (indicado?.alcance != null) { valores[5]=indicado.alcance; fonteAlcance=FONTE_CRIADOR; }
  }
  const r = db.prepare(`INSERT INTO bot_publicacoes(perfil_id,campanha_id,url,publicado_em,legenda,curtidas,comentarios,
    compartilhamentos,salvos,visualizacoes,alcance,fonte_alcance,fonte,medido_em) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(campanha_id,url) DO UPDATE SET legenda=excluded.legenda,
    curtidas=coalesce(excluded.curtidas,curtidas), comentarios=coalesce(excluded.comentarios,comentarios),
    compartilhamentos=coalesce(excluded.compartilhamentos,compartilhamentos), salvos=coalesce(excluded.salvos,salvos),
    visualizacoes=coalesce(excluded.visualizacoes,visualizacoes), alcance=coalesce(excluded.alcance,alcance),
    fonte_alcance=coalesce(excluded.fonte_alcance,fonte_alcance), fonte=excluded.fonte, medido_em=excluded.medido_em
    WHERE bot_publicacoes.perfil_id=excluded.perfil_id`).run(p.id, c.id, url, data, legenda, ...valores, valores[5] == null ? null : fonteAlcance, fonte, quando);
  if (!r.changes) throw erro(409, 'Este conteúdo já foi atribuído a outro participante.');
}
function resumir(c, hoje = dataBR()) {
  const f = db.prepare(`WITH participantes AS (
    SELECT p.*, EXISTS(SELECT 1 FROM bot_publicacoes s WHERE s.perfil_id=p.id) AS postou
    FROM bot_perfis p WHERE p.campanha_id=? AND p.estado!='candidato')
    SELECT count(enviado_em) AS convidados, count(*) FILTER (WHERE estado='convidado') AS aguardando,
    count(aceito_em) AS aceitos, count(*) FILTER (WHERE estado='recusado') AS recusados,
    count(*) FILTER (WHERE estado='sem_resposta') AS sem_resposta, count(autorizado_em) AS autorizados,
    count(*) FILTER (WHERE postou) AS publicaram, count(*) FILTER (WHERE conferir_em<? AND NOT postou) AS prazo_encerrado_sem_post_verificado
    FROM participantes`).get(c.id,hoje);
  const m = db.prepare(`SELECT count(*) AS posts, sum(alcance) AS alcance_somado, count(alcance) AS posts_com_alcance,
    sum(curtidas+comentarios) AS interacoes, count(curtidas+comentarios) AS posts_com_interacoes,
    sum(visualizacoes) AS visualizacoes, sum(compartilhamentos) AS compartilhamentos, sum(salvos) AS salvamentos,
    count(*) FILTER (WHERE alcance>0 AND curtidas+comentarios IS NOT NULL) AS posts_com_taxa,
    100.0 * sum(curtidas+comentarios) FILTER (WHERE alcance>0) / sum(alcance) FILTER (WHERE alcance>0 AND curtidas+comentarios IS NOT NULL) AS taxa_engajamento
    FROM bot_publicacoes WHERE campanha_id=?`).get(c.id);
  return { meta:c.meta, ...f, taxa_postagem:f.aceitos ? 100 * f.publicaram / f.aceitos : null, ...m };
}
function relatorio(c, hoje = dataBR()) {
  const participantes = db.prepare(`SELECT p.id,p.rede,p.handle,p.estado,p.enviado_em,p.aceito_em,p.logistica_em,p.autorizado_em,p.conferir_em,
    p.checado_em,p.cobertura,count(s.id) AS posts FROM bot_perfis p LEFT JOIN bot_publicacoes s ON s.perfil_id=p.id
    WHERE p.campanha_id=? AND p.estado!='candidato' GROUP BY p.id ORDER BY p.id`).all(c.id);
  const posts = db.prepare(`SELECT s.*,p.rede,p.handle FROM bot_publicacoes s JOIN bot_perfis p ON p.id=s.perfil_id
    WHERE s.campanha_id=? ORDER BY s.publicado_em,s.id`).all(c.id);
  return { resumo:resumir(c,hoje), participantes, posts };
}
function planilha(c) {
  const r = relatorio(c);
  const nomes = ['Curtidas', 'Comentários', 'Compartilhamentos', 'Salvamentos', 'Visualizações', 'Alcance'];
  const aba = (nome, titulos, larguras, linhas, subtitulo) => ({ nome, titulo: c.marca + ' · ' + (c.titulo || c.hashtag), subtitulo,
    colunas: titulos.map((titulo, i) => ({ titulo, largura: larguras[i] || 18 })), linhas });
  const campos = { meta: 'Meta de aceites', convidados: 'Convidados', aguardando: 'Aguardando resposta', aceitos: 'Aceites', recusados: 'Recusas', sem_resposta: 'Sem resposta',
    autorizados: 'Autorizados a publicar', publicaram: 'Criadores que postaram', posts: 'Publicações verificadas',
    prazo_encerrado_sem_post_verificado: 'Prazo encerrado sem post verificado', taxa_postagem: 'Taxa de postagem sobre aceites (%)',
    alcance_somado: 'Alcance somado por publicação', posts_com_alcance: 'Posts com alcance informado', interacoes: 'Curtidas + comentários',
    posts_com_interacoes: 'Posts com curtidas e comentários informados', visualizacoes: 'Visualizações informadas',
    taxa_engajamento: 'Interações / alcance das mesmas publicações (%)', posts_com_taxa: 'Posts com dados para a taxa', compartilhamentos: 'Compartilhamentos informados', salvamentos: 'Salvamentos informados' };
  return gerar([
    aba('Resumo', ['Indicador', 'Resultado'], [57, 24], Object.entries(campos).map(([k, nome]) => [nome, r.resumo[k]]),
      'Célula vazia indica dado indisponível. O alcance somado pode contar a mesma pessoa em mais de um post.'),
    aba('Participantes', ['Rede', 'Perfil', 'Situação', 'Convite', 'Aceite', 'Logística', 'Autorização', 'Prazo final', 'Última verificação', 'Cobertura', 'Posts'],
      [15, 28, 20, 27, 27, 27, 27, 18, 27, 18, 10], r.participantes.map(p => [p.rede, p.handle, p.estado, p.enviado_em, p.aceito_em, p.logistica_em,
        p.autorizado_em, p.conferir_em, p.checado_em, p.cobertura, p.posts]), 'Prazos pelo calendário de São Paulo. Horários completos em UTC.'),
    aba('Conteúdos', ['Rede', 'Perfil', 'Publicação', 'Publicado em', ...nomes, 'Fonte do alcance', 'Verificação', 'Atualizado em'],
      [15, 26, 54, 27, 14, 14, 18, 16, 16, 14, 36, 25, 27], r.posts.map(p => [p.rede, p.handle, p.url, p.publicado_em, ...METRICAS.map(k => p[k]),
        p.fonte_alcance, p.fonte, p.medido_em]), 'Métricas por conteúdo e origem da medição.')
  ]);
}
module.exports = { indicar, aguardandoConferencia, registrar, resumir, relatorio, planilha };
