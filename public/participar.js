'use strict';
const raiz = document.querySelector('#participacao');
const codigo = location.hash.slice(1);
const dia = d => d ? d.split('-').reverse().join('/') : '';
function elemento(tag, texto) {
  const el = document.createElement(tag); el.textContent = texto; raiz.appendChild(el); return el;
}
function opcao(acao, rotulo, cor = '') {
  const b = elemento('button', rotulo);
  b.type = 'button'; b.dataset.acao = acao; b.className = cor;
}
function pintarParticipacao(p) {
  raiz.replaceChildren();
  elemento('small', p.simulado ? 'Demonstração · ' + p.marca : p.marca);
  elemento('h1', p.titulo || 'Convite de campanha');
  elemento('p', '@' + p.handle + ' · ' + (p.rede === 'instagram' ? 'Instagram' : 'TikTok'));
  elemento('p', p.oferta);
  if (p.bloco) elemento('p', p.bloco).className = 'condicoes-bot';
  if (p.encerrada) { elemento('p', 'Esta campanha foi encerrada.'); return; }
  if (p.estado === 'convidado' && p.responde_ate <= p.hoje) { elemento('p','O prazo para responder a este convite terminou.'); }
  else if (['reservado','convidado'].includes(p.estado)) {
    if (p.responde_ate) elemento('p', 'A vaga fica reservada até o início de ' + dia(p.responde_ate) + '.');
    opcao('aceitar','Quero participar','primario'); opcao('recusar','Recusar convite');
  } else if (p.estado === 'aceito') {
    if (p.autorizado_em) {
      elemento('h2','Publicação liberada');
      elemento('p','Marque @' + p.marca_rede + ' e use ' + p.hashtag + '. O prazo de publicação vai até ' + dia(p.conferir_em) + '.');
      const form = elemento('form','');
      for (const [nome,rotulo,tipo] of [['url','Link da publicação','url'],['alcance','Contas alcançadas nos Insights (opcional)','number']]) {
        const label=document.createElement('label'); label.className='campo'; label.textContent=rotulo;
        const input=document.createElement('input'); input.name=nome; input.type=tipo; input.required=nome==='url';
        if (tipo==='number') { input.min='0'; input.step='1'; }
        label.appendChild(input); form.appendChild(label);
      }
      const b=document.createElement('button'); b.type='submit'; b.textContent='Informar publicação'; form.appendChild(b);
      form.addEventListener('submit',async ev => { ev.preventDefault(); b.disabled=true; try { await consultar('informar_post',Object.fromEntries(new FormData(form))); }
        catch(e) { elemento('p',e.message); } finally { b.disabled=false; } });
      if (p.links.length) elemento('small',p.links.length+' link(s) informado(s) à marca.');
    } else if (p.hoje < p.confirmar_em) {
      elemento('h2','Participação confirmada');
      elemento('p', (p.modalidade === 'visita' ? 'Combine a visita com a marca. ' : 'Combine o envio do produto com a marca. ') + 'Volte em ' + dia(p.confirmar_em) + ' para confirmar a experiência.');
    } else {
      elemento('h2',p.modalidade === 'visita' ? 'Você fez a visita?' : 'O produto chegou?');
      if (p.pendencia_em) elemento('p','A marca já recebeu seu aviso de pendência. Você pode confirmar aqui quando estiver tudo certo.');
      opcao('confirmar',p.modalidade === 'visita' ? 'Sim, fiz a visita' : 'Sim, recebi o produto','primario');
      opcao('pendencia',p.modalidade === 'visita' ? 'Ainda não consegui visitar' : 'Ainda não recebi');
    }
  } else elemento('p', {recusado:'Sua recusa foi registrada.',sem_resposta:'O prazo para responder terminou.',saiu:'Seu pedido para encerrar os contatos foi registrado.'}[p.estado] || 'Participação encerrada.');
  if (p.estado !== 'saiu') opcao('sair','Parar de receber convites','fantasma');
}
async function consultar(acao, dados = {}) {
  const r = await fetch('/api/participar', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({...dados,codigo,acao}) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.erro || 'Falha ao consultar a participação.');
  pintarParticipacao(d);
}
raiz.addEventListener('click', async ev => {
  const acao = ev.target.dataset.acao;
  if (!acao || (acao === 'sair' && !window.confirm('Encerrar os contatos do Creator Match para este perfil?'))) return;
  const botoes = [...raiz.querySelectorAll('button')]; botoes.forEach(b => { b.disabled = true; });
  try { await consultar(acao); } catch (e) { elemento('p',e.message); } finally { botoes.forEach(b => { b.disabled = false; }); }
});
consultar().catch(e => { raiz.textContent = e.message; });
