'use strict';

const nomeRede = r => r === 'instagram' ? 'Instagram' : 'TikTok';
const estadoBot = { reservado: 'Convite na fila', convidado: 'Aguardando resposta', aceito: 'Aceitou', recusado: 'Recusou', sem_resposta: 'Sem resposta', saiu: 'Pediu para sair' };
const tipoBot = { convite: 'Convite', confirmacao: 'Confirmar experiência', autorizacao: 'Liberação para publicar' };
const botHoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const valorBot = n => n == null ? 'Indisponível' : num(n);
const campoBot = (nome, rotulo, atributos = '') => `<label class="campo">${rotulo}<input name="${nome}" ${atributos}></label>`;
const checkBot = (nome, rotulo, marcado = false) => `<label class="opcao-bot"><input type="checkbox" name="${nome}" ${marcado ? 'checked' : ''}> ${rotulo}</label>`;
const enviarBot = (rota, id, dados = {}) => api('POST', '/api/bot/' + rota, { ...dados, id: Number(id) });
const botoesForm = texto => `<div class="linha"><button type="submit" class="primario">${texto}</button><button type="button" class="fantasma" data-acao="janela-fechar">Fechar</button></div>`;
const dadosForm = f => Object.fromEntries(new FormData(f));
function iniciarBot(c) {
  if (!c.criterios.nichos?.length) return `<div class="cartao"><h2>Bot de campanha</h2><p>Salve os nichos, as cidades e a meta de aceites do briefing para iniciar a descoberta.</p><a class="botao" href="#/campanha/${c.id}/briefing">Preencher briefing</a></div>`;
  if (c.status !== 'rascunho' || Object.keys(c.contagens.lista).length) return '<div class="cartao">Esta campanha já usa a lista de convites da base. O bot pode ser ativado ao criar uma nova campanha.</div>';
  return `<form class="cartao" data-form="bot-ativar" data-id="${c.id}"><h2>Ativar bot de campanha</h2>
    <p>${num(c.meta)} aceites · ${esc(c.criterios.nichos.map(n => estado.taxonomia.find(t => t.id === n)?.nome || n).join(', '))} · ${num(c.criterios.seguidores_min)} a ${num(Math.min(30000,c.criterios.seguidores_max))} seguidores</p>
    <div class="duas">${campoBot('inicio','Início da campanha', 'type="date" required value="' + botHoje() + '"')}
      <label class="campo">Experiência<select name="modalidade"><option value="produto">Envio de produto</option><option value="visita">Visita ao estabelecimento</option></select></label></div>
    ${campoBot('oferta','O que a marca oferece ao criador', 'required maxlength="320" placeholder="Ex.: kit de skincare e destaque nos stories da marca"')}
    <div class="duas">${campoBot('instagram','@ da marca no Instagram', 'placeholder="@marca"')}${campoBot('tiktok','@ da marca no TikTok', 'placeholder="@marca"')}</div>
    <div class="duas">${campoBot('hashtag','Hashtag da campanha', 'required placeholder="#MinhaCampanha"')}
    ${campoBot('proximas','Cidades próximas aceitas', 'placeholder="Ex.: Osasco, Barueri"')}</div>
    ${checkBot('coleta','Buscar perfis e conferir posts com a Modash RAW')}
    ${checkBot('automatico','Enviar pela conta conectada da marca em conversas autorizadas')}
    ${checkBot('simulado','Campanha de demonstração com dados fictícios')}
    <button type="submit" class="primario">Ativar bot</button></form>`;
}
FORMS['bot-ativar'] = async f => {
  await enviarBot('ativar', f.dataset.id, { ...dadosForm(f), coleta: f.coleta.checked, automatico: f.automatico.checked, simulado: f.simulado.checked });
  await redesenhar();
};
function botaoBot(acao, texto, c, extra = '') {
  return `<button class="pequeno" data-acao="bot-${acao}" data-id="${c}" ${extra}>${texto}</button>`;
}
function operacoesBot(p, c, b) {
  const acao = (v, t) => botaoBot('participacao', t, c.id, `data-perfil="${p.id}" data-op="${v}"`);
  const botoes = [];
  if (p.estado === 'convidado') botoes.push(acao('aceitar','Registrar aceite'), acao('recusar','Registrar recusa'));
  if (p.estado === 'aceito') {
    if (!p.logistica_em && !p.autorizado_em) botoes.push(acao('logistica', b.modalidade === 'visita' ? 'Registrar agendamento' : 'Registrar envio do produto'));
    if (!p.autorizado_em && b.confirmar_em <= botHoje()) botoes.push(acao('confirmar','Confirmar experiência'), acao('pendencia','Registrar pendência'));
    if (p.autorizado_em) botoes.push(botaoBot('post','Conferir publicação',c.id,`data-perfil="${p.id}"`));
  }
  if (['convidado','aceito','reservado'].includes(p.estado)) botoes.push(botaoBot('contato','Atualizar contato',c.id,`data-perfil="${p.id}"`),acao('sair','Registrar saída'));
  if (p.caminho_portal) botoes.push(`<a target="_blank" rel="noopener" href="${esc(p.caminho_portal)}">Link do criador</a>`);
  return botoes.join(' ');
}
async function abaBot(c, cab) {
  if (!c.contagens.bot) return pintar(cab + iniciarBot(c));
  const pagina = new URLSearchParams(location.hash.split('?')[1] || '').get('pagina') || 1;
  const d = await api('GET', '/api/bot?id=' + c.id + '&pagina=' + encodeURIComponent(pagina));
  const b = d.config, r = d.resumo, fechada = ['encerrada','concluida'].includes(c.status);
  const link = n => '#/campanha/' + c.id + '/bot?pagina=' + n;
  const botao = (a, t) => botaoBot(a, t, c.id);
  const metrica = (rotulo, v) => `<div><strong>${v}</strong><small>${rotulo}</small></div>`;
  const taxa = n => n == null ? 'Indisponível' : num(Math.round(n * 100) / 100) + '%';
  const progresso = pct(r.aceitos, r.meta);
  pintar(cab + `<section class="cartao"><div class="item-topo"><h2>${b.simulado ? 'Demonstração da campanha' : 'Operação da campanha'}</h2>
      <a class="botao pequeno" href="/api/bot/relatorio.xlsx?id=${c.id}">Baixar relatório Excel</a></div>
    <p>${esc(b.oferta)} · ${esc(b.hashtag)}</p><p class="fraco">Início em ${quando(b.inicio)} · Confirmação ${b.modalidade === 'visita' ? 'da visita' : 'do recebimento'} a partir de ${quando(b.confirmar_em)}.</p>
    <h3>${num(r.aceitos)} de ${num(r.meta)} aceites · ${num(progresso)}% da meta</h3>
    ${barra(progresso)}
    <div class="metricas-bot">${metrica('Convites enviados',num(r.convidados))}${metrica('Aguardando resposta',num(r.aguardando))}${metrica('Recusas',num(r.recusados))}${metrica('Sem resposta',num(r.sem_resposta))}${metrica('Criadores que postaram',num(r.publicaram))}</div>
    <div class="linha">${fechada ? '' : botao('rodar','Atualizar agora') + botao('pausa', c.convites_pausados ? 'Retomar contatos' : 'Pausar contatos') + (b.simulado ? botao('exemplo','Carregar perfis fictícios') : botaoBot('integracoes','Configurar integrações',c.id,`data-coleta="${+b.coleta}" data-auto="${+b.automatico}"`))}</div>
    ${!b.simulado ? `<p class="fraco">Descoberta pelas redes: ${b.coleta && b.conexao ? 'ativa' : b.coleta ? 'aguardando acesso Modash RAW' : 'desligada'}. Envio automático: ${!b.automatico ? 'desligado' : b.canais.length && b.portal ? esc(b.canais.map(nomeRede).join(', ')) : 'aguardando conta da marca e endereço público'}. Limite de leituras externas: ${num(b.limite_leituras)} por dia.</p>` : ''}
    ${d.leitura.em ? `<small>Última busca em ${quando(d.leitura.em)}. ${esc((d.leitura.avisos || []).join(' · '))}</small>` : ''}</section>
    <section class="cartao"><h2>Fila de mensagens</h2>
    ${d.fila.length ? d.fila.map(m => `<div class="item"><div class="item-topo"><b>@${esc(m.handle)} · ${nomeRede(m.rede)}</b>
      <span class="linha">${m.tipo === 'convite' ? aderenciaConvite(m.nota) : ''}<span>${tipoBot[m.tipo]}</span></span></div>
      ${m.tipo === 'convite' && m.motivo ? `<p class="fraco">${esc(m.motivo)}</p>` : ''}
      <div class="linha">${m.situacao === 'pendente' ? botaoBot('mensagem','Preparar envio',c.id,`data-msg="${m.id}" data-op="abrir"`) :
        ['rever','enviada','nao_enviada'].map((v,i) => botaoBot('mensagem',['Ver texto','Confirmar que foi enviada','Conferi e não foi enviada'][i],c.id,`data-msg="${m.id}" data-op="${v}"`)).join('')}</div>
      ${m.detalhe ? `<small>${esc(m.detalhe)}</small>` : ''}</div>`).join('') : '<p class="fraco">Nenhuma mensagem pendente.</p>'}</section>
    <section class="cartao"><div class="item-topo"><h2>Descoberta de perfis</h2>${fechada ? '' : botaoBot('perfil','Registrar perfil conferido',c.id,`data-ig="${+!!b.instagram}" data-tt="${+!!b.tiktok}"`)}</div>
      <p class="fraco">${num(d.total)} perfis em avaliação · ${num(d.vagas)} vagas sem convite em andamento.</p>
      ${d.candidatos.map(p => `<div class="item"><div class="item-topo"><b>@${esc(p.handle)} · ${nomeRede(p.rede)}</b><span class="linha"><small>${num(p.seguidores)} seguidores</small>${aderenciaConvite(p.nota)}</span></div>
        <p>${esc(p.motivo)}${p.cidade ? ' · '+esc(p.cidade) : ''}</p>
        <div class="linha">${p.prova && !b.simulado ? `<a href="${esc(p.prova)}" target="_blank" rel="noopener">Ver post com #publi</a>` : ''}
        ${p.bloqueado ? 'Contato bloqueado' : (p.permissao ? 'Contato autorizado' : 'Sem autorização registrada') + (fechada ? '' : ' '+botaoBot('contato','Dados de contato e residência',c.id,`data-perfil="${p.id}"`))}</div></div>`).join('')}
      <div class="linha">${d.pagina > 1 ? `<a href="${link(d.pagina-1)}">Anterior</a>` : ''}${d.pagina*40 < d.total ? `<a href="${link(d.pagina+1)}">Próxima página</a>` : ''}</div></section>
    <section class="cartao"><h2>Participantes</h2>${d.contatos.map(p => `<div class="item"><div class="item-topo"><b>@${esc(p.handle)} · ${nomeRede(p.rede)}</b><span class="linha">${aderenciaConvite(p.nota)}<span class="chip">${p.autorizado_em ? 'Publicação autorizada' : estadoBot[p.estado] || esc(p.estado)}</span></span></div>
      <p class="fraco">${p.conferir_em ? 'Verificar publicação em '+quando(p.conferir_em) : p.pendencia_em ? 'Criador informou pendência em '+quando(p.pendencia_em) : p.logistica_em ? 'Logística registrada em '+quando(p.logistica_em) : p.estado === 'convidado' ? 'Resposta até o início de '+quando(p.responde_ate) : ''}
      ${p.checado_em ? ' · Última leitura '+quando(p.checado_em)+' ('+esc(p.cobertura)+')' : ''}</p><div class="linha">${fechada ? '' : operacoesBot(p,c,b)}</div></div>`).join('') || '<p class="fraco">Os convites selecionados aparecerão aqui.</p>'}</section>
    ${d.links.length ? `<section class="cartao"><h2>Links informados pelos criadores</h2>${d.links.map(l=>`<p>@${esc(l.handle)} · <a target="_blank" rel="noopener" href="${esc(l.url)}">Ver publicação</a> · ${botaoBot('post','Conferir',c.id,`data-perfil="${l.perfil_id}" data-url="${esc(l.url)}"`)}</p>`).join('')}</section>` : ''}
    <section class="cartao"><h2>Resultados da campanha</h2><div class="metricas-bot">
      ${metrica('Publicações verificadas',num(r.posts))}${metrica('Taxa de postagem sobre aceites',taxa(r.taxa_postagem))}${metrica('Alcance somado por post',valorBot(r.alcance_somado))}${metrica('Curtidas + comentários',valorBot(r.interacoes))}${metrica('Visualizações',valorBot(r.visualizacoes))}${metrica('Engajamento por alcance',taxa(r.taxa_engajamento))}</div>
    <p class="fraco">Alcance informado em ${r.posts_com_alcance} de ${r.posts} posts. Uma pessoa pode aparecer no alcance de mais de um conteúdo. A taxa usa os ${r.posts_com_taxa} posts com alcance positivo, curtidas e comentários. ${r.prazo_encerrado_sem_post_verificado} participante(s) com prazo encerrado sem postagem verificada.</p></section>`);
}
ACOES['bot-rodar'] = async b => { const r = await enviarBot('rodar', b.dataset.id); toast(r.andamento ? 'Atualização em andamento.' : 'Fila e prazos atualizados.'); await redesenhar(); };
ACOES['bot-pausa'] = async b => { await api('PATCH','/api/campanha?id='+b.dataset.id,{ convites_pausados: b.textContent.startsWith('Pausar') }); await redesenhar(); };
ACOES['bot-exemplo'] = async b => { await enviarBot('exemplo',b.dataset.id); await redesenhar(); };
ACOES['bot-integracoes'] = b => janela(`<form data-form="bot-integracoes" data-id="${b.dataset.id}"><h2>Integrações da campanha</h2>${checkBot('coleta','Usar as leituras Modash RAW da organização',b.dataset.coleta==='1')}${checkBot('automatico','Enviar em conversas autorizadas pela conta conectada da marca',b.dataset.auto==='1')}${botoesForm('Salvar')}</form>`);
FORMS['bot-integracoes'] = async f => { await enviarBot('integracoes',f.dataset.id,{coleta:f.coleta.checked,automatico:f.automatico.checked}); await redesenhar(); };
ACOES['bot-perfil'] = b => janela(`<form data-form="bot-perfil" data-id="${b.dataset.id}"><h2>Registrar perfil conferido</h2>
    <label class="campo">Rede<select name="rede">${b.dataset.ig==='1'?'<option value="instagram">Instagram</option>':''}${b.dataset.tt==='1'?'<option value="tiktok">TikTok</option>':''}</select></label>
    ${campoBot('handle','@ do criador','required')}${campoBot('seguidores','Seguidores observados','required type="number" min="0" step="1"')}
    ${campoBot('bio','Biografia pública')}${campoBot('cidade','Cidade de residência declarada')}${campoBot('uf','UF','maxlength="2"')}
    ${[1,2].map(i => `<h3>${i===1 ? 'Publicação com #publi' : 'Outra publicação do perfil (opcional)'}</h3>${campoBot('url'+i,'Link da publicação','type="url" '+(i===1?'required':''))}${campoBot('dia'+i,'Data','type="date" '+(i===1?'required':''))}${campoBot('legenda'+i,'Legenda original',i===1?'required':'')}`).join('')}
    ${checkBot('publico','Conferi que o perfil é público e que os posts são de sua autoria')}${botoesForm('Registrar evidência')}</form>`);
FORMS['bot-perfil'] = async f => {
  if (!f.publico.checked) throw new Error('Confira a privacidade do perfil e a autoria.');
  const d = dadosForm(f); const posts = [1,2].filter(i => d['url'+i]).map(i => ({ url:d['url'+i], legenda:d['legenda'+i], publicado_em:d['dia'+i] }));
  const r = await enviarBot('perfis',f.dataset.id,{perfis:[{...d, publico:true, posts}]});
  toast(r.registrados ? 'Perfil atualizado.' : 'Este perfil não atende aos critérios de descoberta.'); await redesenhar();
};
ACOES['bot-contato'] = b => janela(`<form data-form="bot-contato" data-id="${b.dataset.id}" data-perfil="${b.dataset.perfil}"><h2>Contato autorizado</h2>
  ${campoBot('permissao','Onde o criador autorizou convites desta marca?','required maxlength="200"') }
  ${campoBot('cidade','Cidade de residência declarada')}${campoBot('uf','UF','maxlength="2"')}
  ${campoBot('pessoa','Identificador comum, se as contas forem da mesma pessoa')}
  <details><summary>Conversa iniciada pelo criador</summary>${campoBot('conversa','ID do destinatário no Instagram ou da conversa no TikTok')}
  ${campoBot('entrada_em','Data e hora da última mensagem recebida','type="datetime-local"')}</details>${botoesForm('Salvar autorização')}</form>`);
FORMS['bot-contato'] = async f => { const d=dadosForm(f); await enviarBot('contato',f.dataset.id,{...d,perfil_id:Number(f.dataset.perfil), entrada_em:d.entrada_em ? new Date(d.entrada_em).toISOString() : ''}); await redesenhar(); };
ACOES['bot-mensagem'] = async b => {
  const acao=b.dataset.op, r=await enviarBot('mensagem',b.dataset.id,{mensagem_id:Number(b.dataset.msg),acao});
  if (!r.texto) return redesenhar();
  await redesenhar();
  const portal = new URL(r.caminho_portal,location.origin).href;
  janela(`<h2>Mensagem da campanha</h2><textarea id="bot-texto" class="texto-convite" readonly>${esc(r.texto.includes(r.caminho_portal) ? r.texto : r.texto+'\n\n'+portal)}</textarea>
    <div class="linha"><button data-acao="bot-copiar">Copiar mensagem</button>${r.link ? `<a class="botao" href="${esc(r.link)}" target="_blank" rel="noopener">Abrir pela conta da marca</a>`:''}<a target="_blank" rel="noopener" href="${esc(r.caminho_portal)}">Ver página do criador</a><button data-acao="janela-fechar">Fechar</button></div>`);
};
ACOES['bot-copiar'] = async () => toast(await copiar($('#bot-texto').value) ? 'Mensagem copiada.' : 'Selecione o texto para copiar.');
ACOES['bot-participacao'] = async b => {
  if (b.dataset.op==='sair' && !await confirmar('Registrar saída','O perfil pediu para encerrar os contatos?', 'Registrar saída')) return;
  await enviarBot('participacao',b.dataset.id,{perfil_id:Number(b.dataset.perfil),acao:b.dataset.op}); await redesenhar();
};
ACOES['bot-post'] = b => janela(`<form data-form="bot-post" data-id="${b.dataset.id}" data-perfil="${b.dataset.perfil}"><h2>Conferir publicação e métricas</h2>
  ${campoBot('url','Link do conteúdo','type="url" required value="'+esc(b.dataset.url || '')+'"')}${campoBot('publicado_em','Data e hora da publicação','type="datetime-local" required step="1"')}
  <label class="campo">Legenda original<textarea name="legenda" required></textarea></label>${campoBot('mencoes','Perfis marcados na publicação','placeholder="@marca"')}
  <p class="fraco">Deixe em branco os números indisponíveis. Para atualizar métricas, use o mesmo link.</p><div class="duas">
  ${Object.entries({curtidas:'Curtidas',comentarios:'Comentários',compartilhamentos:'Compartilhamentos',salvos:'Salvamentos',visualizacoes:'Visualizações',alcance:'Contas alcançadas'}).map(([k,v])=>campoBot(k,v,'type="number" min="0" step="1"')).join('')}</div>
  ${campoBot('fonte_alcance','Fonte do alcance','placeholder="Ex.: Insights enviados pelo criador"')}${checkBot('autoria','Conferi a autoria, a legenda e as marcações no conteúdo original')}${botoesForm('Salvar publicação')}</form>`);
FORMS['bot-post'] = async f => { const d=dadosForm(f); await enviarBot('post',f.dataset.id,{...d,perfil_id:Number(f.dataset.perfil),publicado_em:new Date(d.publicado_em).toISOString(),
  mencoes:d.mencoes.split(/[,\s]+/).map(x=>x.replace(/^@/,'').toLowerCase()),autoria_conferida:f.autoria.checked}); await redesenhar(); };
