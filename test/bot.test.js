'use strict';
const ajuda = require('./ajuda');
const test = require('node:test');
const assert = require('node:assert/strict');
const { db, agora } = require('../lib/db');
const { dataBR, somarDias } = require('../lib/datas');
const campanhas = require('../lib/campanhas');
const bot = require('../lib/bot');
const perfis = require('../lib/bot-perfis');
const redes = require('../lib/bot-redes');
const rotina = require('../lib/bot-rotina');
const relatorio = require('../lib/bot-relatorio');

const u = ajuda.criarUsuario({ papel: 'vendedor' });
const base = '2026-10-01T14:00:00.000Z';
const instanteNoDia = d => somarDias('2026-10-01',d) + 'T14:00:00.000Z';
function campanha(op = {}, criterios = {}) {
  const id = campanhas.criar({ marca:'Casa Teste', titulo:'Encontro', criterios:{ nichos:['beleza'], quantidade:1, cidades:['São Paulo'], ufs:['SP'], ...criterios } },u);
  return bot.ativar(id,{inicio:'2026-10-01',modalidade:'produto',oferta:'Um kit de maquiagem e destaque nos stories da marca.',hashtag:'#CasaTeste',
    instagram:'casateste',tiktok:'casateste_tt',proximas:'Osasco',...op},u);
}
function entrada(h, op = {}) {
  const rede = op.rede || 'instagram';
  const url = n => rede === 'instagram' ? 'https://www.instagram.com/p/' + h + n + '/' : 'https://www.tiktok.com/@'+h+'/video/123'+n;
  return { handle:h, rede, publico:true, seguidores:30000, posts:[{url:url(1),legenda:'Tutorial de maquiagem #PUBLI.',publicado_em:'2026-09-22'},
    {url:url(2),legenda:'Make com batom e blush',publicado_em:'2026-09-23'}], ...op };
}
function perfil(c,h,op = {},quando = base) {
  const id = perfis.gravar(c,entrada(h,op),'Teste',quando);
  if (id) bot.autorizarContato(c,bot.participante(c,id),{permissao:'Opt-in de teste'},u);
  return id;
}
const msg = (id,tipo='convite') => db.prepare('SELECT * FROM bot_mensagens WHERE perfil_id=? AND tipo=?').get(id,tipo);
function enviar(c,id,quando = base) {
  const m = msg(id);
  bot.assumir(c,m,'manual',quando);
  bot.concluirEnvio(c,m,'teste',quando);
}
test('descoberta exige perfil público, seguidores conhecidos até 30 mil e prova de #publi em post válido', () => {
  const c = campanha();
  assert.ok(perfis.gravar(c,entrada('nano',{seguidores:250}),'Teste',base));
  assert.ok(perfis.gravar(c,entrada('limite'),'Teste',base));
  assert.equal(perfis.gravar(c,entrada('maior',{seguidores:30001}),'Teste',base),null);
  assert.equal(perfis.gravar(c,entrada('fechado',{publico:false}),'Teste',base),null);
  assert.throws(()=>perfis.gravar(c,entrada('incerto',{seguidores:null}),'Teste',base),/seguidores/);
  const parecido=entrada('parecido');
  parecido.posts[0].legenda='maquiagem #publicidade #publipost #publi_2026';
  assert.equal(perfis.gravar(c,parecido,'Teste',base),null);
  parecido.posts[0].legenda='Maquiagem #publi'; parecido.posts[0].publicado_em=instanteNoDia(3);
  assert.equal(perfis.gravar(c,parecido,'Teste',base),null);
  const outro=entrada('autor',{rede:'tiktok'}); outro.posts[0].url='https://www.tiktok.com/@outra_pessoa/video/123';
  assert.equal(perfis.gravar(c,outro,'Teste',base),null);
  const ig=perfil(c,'duas'), tt=perfil(c,'duas',{rede:'tiktok'});
  assert.notEqual(ig,tt);
  const curado=entrada('duas',{publico:false});
  perfis.gravar(c,curado,'Teste',base);
  assert.equal(bot.participante(c,ig).nota,0);
});
test('o ranking distingue residência, cidade próxima e localização desconhecida sem tomar um post como residência', () => {
  const c=campanha();
  const indef=perfil(c,'viagem',{bio:'Viagem para São Paulo'});
  const proximo=perfil(c,'vizinha',{cidade:'Osasco'}), local=perfil(c,'local',{bio:'Moro em Sao Paulo'});
  const semOpt=perfis.gravar(c,entrada('semopt',{cidade:'São Paulo'}),'Teste',base);
  assert.equal(bot.participante(c,indef).cidade,'');
  assert.ok(bot.participante(c,local).nota > bot.participante(c,proximo).nota);
  bot.organizar(c,base);
  assert.equal(bot.participante(c,local).estado,'reservado');
  assert.equal(bot.participante(c,semOpt).estado,'candidato');
  const mudou=entrada('local',{seguidores:31000});
  perfis.gravar(c,mudou,'Teste',base);
  bot.organizar(c,base);
  assert.equal(bot.participante(c,local).estado,'candidato');
  assert.equal(bot.participante(c,proximo).estado,'reservado');
});
test('uma pessoa vinculada tem um convite por campanha e a recusa ou o vencimento repõe a vaga', () => {
  const c=campanha();
  const a=perfil(c,'um',{pessoa:'conta-comum'}), b=perfil(c,'outrarede',{rede:'tiktok',pessoa:'conta-comum'}), d=perfil(c,'dois'), e=perfil(c,'tres');
  bot.organizar(c,base); enviar(c,a);
  bot.agir(c,a,'recusar',u.id,instanteNoDia(1));
  assert.equal(bot.participante(c,b).estado,'candidato');
  assert.equal(bot.participante(c,d).estado,'reservado');
  enviar(c,d,instanteNoDia(1)); bot.organizar(c,instanteNoDia(4));
  assert.equal(bot.participante(c,d).estado,'convidado');
  bot.organizar(c,instanteNoDia(5)); bot.organizar(c,instanteNoDia(5));
  assert.equal(bot.participante(c,d).estado,'sem_resposta');
  assert.equal(bot.participante(c,e).estado,'reservado');
  assert.throws(()=>bot.agir(c,d,'aceitar',u.id,instanteNoDia(5)),/prazo/);
  assert.equal(relatorio.relatorio(c).resumo.sem_resposta,1);
});
for (const modalidade of ['produto','visita']) test('D+15, liberação e relatório com métricas parciais na modalidade '+modalidade, () => {
  const c=campanha({modalidade}), id=perfil(c,'teste_'+modalidade);
  bot.organizar(c,base); enviar(c,id);
  bot.agir(c,id,'aceitar',null,instanteNoDia(1));
  bot.agir(c,id,'logistica',u.id,instanteNoDia(4));
  assert.throws(()=>bot.agir(c,id,'confirmar',null,instanteNoDia(14)),/confirmação abre/);
  bot.organizar(c,instanteNoDia(15)); assert.ok(msg(id,'confirmacao'));
  bot.agir(c,id,'pendencia',null,instanteNoDia(15));
  assert.equal(bot.participante(c,id).autorizado_em,null);
  bot.agir(c,id,'confirmar',null,instanteNoDia(17)); bot.agir(c,id,'confirmar',null,instanteNoDia(18));
  const p=bot.participante(c,id); assert.equal(p.conferir_em,somarDias('2026-10-01',32));
  assert.equal(msg(id,'confirmacao').situacao,'cancelada'); assert.ok(msg(id,'autorizacao'));
  const post={url:'https://www.instagram.com/reel/ABCDE/',publicado_em:instanteNoDia(18),legenda:'Minha visita @casateste. #CasaTeste',curtidas:10,comentarios:0,visualizacoes:500};
  for (const alteracao of [{publicado_em:instanteNoDia(16)},{publicado_em:instanteNoDia(33)},{legenda:'@casateste.loja #CasaTeste'},{legenda:'@casateste #CasaTesteExtra'}])
    assert.throws(()=>relatorio.registrar(c,p,{...post,...alteracao},'teste',instanteNoDia(34)));
  relatorio.registrar(c,p,post,'teste',instanteNoDia(32));
  let r=relatorio.relatorio(c,instanteNoDia(32).slice(0,10)).resumo;
  assert.deepEqual([r.aceitos,r.publicaram,r.posts,r.interacoes,r.alcance_somado,r.taxa_engajamento],[1,1,1,10,null,null]);
  assert.throws(()=>relatorio.registrar(c,p,{...post,alcance:100},'teste',instanteNoDia(32)),/origem do alcance/);
  relatorio.registrar(c,p,{...post,url:'https://instagram.com/p/ABCDE/?igsh=abc',alcance:100,fonte_alcance:'Insights do criador'},'teste',instanteNoDia(32));
  relatorio.registrar(c,p,{...post,url:'https://instagram.com/p/OUTRO/',curtidas:null,comentarios:null,alcance:0,fonte_alcance:'Insights'},'teste',instanteNoDia(32));
  r=relatorio.relatorio(c).resumo;
  assert.deepEqual([r.posts,r.publicaram,r.taxa_postagem,r.posts_com_alcance,r.posts_com_taxa,r.taxa_engajamento,r.visualizacoes],[2,1,100,2,1,10,1000]);
  assert.equal(relatorio.planilha(c).subarray(0,2).toString(),'PK');
});
test('saída impede convites nas demais campanhas e na base importada depois', () => {
  const c=campanha(), id=perfil(c,'sairglobal');
  bot.organizar(c,base); enviar(c,id); bot.agir(c,id,'sair',null,base);
  const d=campanha(), novo=perfis.gravar(d,entrada('sairglobal'),'teste',base);
  assert.throws(()=>bot.autorizarContato(d,bot.participante(d,novo),{permissao:'depois'},u),/encerrado/);
  require('../lib/criadores').importar([{handle:'sairglobal',escopo_contato:'sim'}]);
  assert.equal(db.prepare("SELECT nao_contatar FROM criadores WHERE handle='sairglobal'").get().nao_contatar,1);
});
test('as duas fontes descobrem fora da base, paginam e reutilizam a leitura do perfil', async t => {
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    assert.equal(opts.headers.Authorization,'Bearer ficticio'); const u=new URL(url);
    const data=Math.floor(Date.parse(base)/1000)-100;
    if (u.pathname.endsWith('/ig/hashtag-feed')) return Response.json({items:[{code:'IG2',user:{username:'descoberta'},taken_at:data,caption:{text:'maquiagem #publi'}}],more_available:!u.searchParams.has('after'),end_cursor:'segunda'});
    if (u.pathname.endsWith('/ig/user-info')) return Response.json({username:'descoberta',follower_count:30000,is_private:false,biography:'Moro em São Paulo'});
    if (u.pathname.endsWith('/ig/user-feed')) return Response.json({items:[{code:'IG3',user:{username:'descoberta'},taken_at:data,caption:{text:'maquiagem'}}],more_available:false});
    const tt={id:'200',author:{uniqueId:'descoberta'},createTime:data,desc:'maquiagem #publi'};
    if (u.pathname.endsWith('challenge-feed')) return Response.json({success:true,challenge_feed:{itemList:[tt]},hasMore:false});
    if (u.pathname.endsWith('tiktok/user-info')) return Response.json({success:true,user_info:{userInfo:{user:{uniqueId:'descoberta',privateAccount:false},stats:{followerCount:1200}}}});
    if (u.pathname.endsWith('tiktok/user-feed')) return Response.json({success:true,user_feed:{items:[{...tt,id:'201'}]},hasMore:false});
    throw new Error('Rota inesperada '+u.pathname);
  });
  process.env.MODASH_TOKEN='ficticio'; t.after(()=>delete process.env.MODASH_TOKEN);
  const c=campanha({coleta:true});
  for (const rede of perfis.REDES) assert.equal((await redes.descobrir(c,rede)).processados,1);
  const rows=db.prepare('SELECT * FROM bot_perfis WHERE campanha_id=?').all(c.id);
  assert.equal(rows.length,2); assert.ok(rows.every(p=>p.nota>0 && !perfis.permissao(p)));
  const chamadas=globalThis.fetch.mock.calls.length;
  await redes.descobrir(c,'instagram'); assert.equal(globalThis.fetch.mock.calls.length-chamadas,2);
});
test('envios oficiais usam a conta da marca e o recibo da rede; falha incerta nunca reenvia sozinha', async t => {
  const env={BOT_IG_MARCA:'casateste',BOT_IG_ID:'11',BOT_IG_TOKEN:'teste',BOT_TT_MARCA:'casateste_tt',BOT_TT_ID:'22',BOT_TT_TOKEN:'teste',BOT_URL_PUBLICA:'https://campanha.example'};
  Object.assign(process.env,env);t.after(()=>Object.keys(env).forEach(k=>delete process.env[k]));
  const c=campanha({automatico:true},{quantidade:3});
  const ids=[['ig','instagram'],['tt','tiktok'],['falha','instagram']].map(([h,rede])=>{
    const id=perfil(c,h,{rede},agora());
    bot.autorizarContato(c,bot.participante(c,id),{permissao:'Conversa com a marca',conversa:'destino'+h,entrada_em:agora()},u);
    return id;
  });
  const chamadas=[];
  t.mock.method(globalThis,'fetch',async (url,op)=>{
    const d=JSON.parse(op.body); chamadas.push(d); assert.ok(op.signal);
    if (String(url).includes('tiktok.com')) { assert.equal(d.recipient,'destinott'); assert.equal(d.text.body.includes('/participar.html#'),true); return Response.json({code:0,data:{message:{message_id:'tt123'}}}); }
    if (d.recipient.id==='destinofalha') throw new Error('timeout simulado');
    return Response.json({message_id:'ig123'});
  });
  bot.organizar(c); await Promise.all([rotina.despachar(c),rotina.despachar(c)]); await rotina.despachar(c);
  assert.equal(chamadas.length,3,JSON.stringify(ids.map(id=>msg(id).detalhe)));
  assert.deepEqual(ids.map(id=>msg(id).situacao),['enviada','enviada','conferir']);
  assert.equal(bot.participante(c,ids[2]).enviado_em,null);
  assert.equal(redes.podeEnviar({...c,instagram:'outramarca'},bot.participante(c,ids[0])),false);
  assert.equal(redes.podeEnviar(c,{...bot.participante(c,ids[1]),entrada_em:instanteNoDia(-1)}),false);
});
test('a conferência automática valida a autoria e a janela; falha de leitura mantém o relatório pendente',async t=>{
  process.env.MODASH_TOKEN='teste';t.after(()=>delete process.env.MODASH_TOKEN);
  const c=campanha({coleta:true}),id=perfil(c,'medicao',{rede:'tiktok'});
  bot.organizar(c,base);enviar(c,id);bot.agir(c,id,'aceitar',null,base);bot.agir(c,id,'confirmar',null,instanteNoDia(15));
  let paginas=0;
  t.mock.method(globalThis,'fetch',async url=>{
    if (!paginas++) return new Response('falha',{status:503});
    const item={id:'147',createTime:Date.parse(instanteNoDia(20))/1000,author:{uniqueId:'medicao'},desc:'#casateste @casateste_tt',stats:{diggCount:2,commentCount:1,playCount:50}};
    return Response.json({success:true,user_feed:{items:[item,{...item,id:'148',author:{uniqueId:'alheio'}}]},hasMore:false});
  });
  await rotina.rodar(c.id,instanteNoDia(30)); assert.equal(bot.participante(c,id).cobertura,'falhou');
  await rotina.rodar(c.id,instanteNoDia(31)); assert.equal(bot.participante(c,id).cobertura,'conferido');
  const r=relatorio.relatorio(c).resumo; assert.deepEqual([r.publicaram,r.posts,r.interacoes,r.visualizacoes,r.alcance_somado],[1,1,3,50,null]);
});
test('portal, permissões de vendedor, pausa e download passam pelas rotas da aplicação',async t=>{
  const servidor=await ajuda.subirServidor(); t.after(servidor.fechar);
  const dono=await ajuda.entrar(servidor.base,u), outro=await ajuda.entrar(servidor.base,ajuda.criarUsuario({papel:'vendedor'})), publico=ajuda.cliente(servidor.base);
  const c=campanha({simulado:true,inicio:somarDias(dataBR(),-16)}), id=perfil(c,'portal',{},agora());
  bot.organizar(c); const m=msg(id), codigo=bot.caminhoPortal(id).split('#')[1];
  const painel = (await dono.pedir('GET', '/api/bot?id=' + c.id)).dados;
  const participante = bot.participante(c, id);
  assert.ok(participante.nota > 0);
  assert.equal(painel.fila.find(item => item.id === m.id).nota, participante.nota);
  assert.equal(painel.contatos.find(item => item.id === id).motivo, participante.motivo);
  assert.equal((await outro.pedir('GET','/api/bot?id='+c.id)).status,403);
  assert.equal((await publico.pedir('GET','/api/bot/relatorio.xlsx?id='+c.id)).status,401);
  assert.equal((await outro.pedir('POST','/api/bot/mensagem',{id:c.id,mensagem_id:m.id,acao:'abrir'})).status,403);
  await dono.pedir('PATCH','/api/campanha?id='+c.id,{convites_pausados:true});
  assert.equal((await dono.pedir('POST','/api/bot/mensagem',{id:c.id,mensagem_id:m.id,acao:'abrir'})).status,409);
  await dono.pedir('PATCH','/api/campanha?id='+c.id,{convites_pausados:false});
  const abrir=await dono.pedir('POST','/api/bot/mensagem',{id:c.id,mensagem_id:m.id,acao:'abrir'});assert.equal(abrir.status,200);assert.equal(abrir.dados.link,null);
  assert.equal((await publico.pedir('POST','/api/participar',{codigo,acao:'aceitar'})).dados.estado,'aceito');
  assert.ok((await publico.pedir('POST','/api/participar',{codigo,acao:'confirmar'})).dados.autorizado_em);
  assert.equal((await publico.pedir('POST','/api/participar',{codigo:'invalido'})).status,404);
  const x=await dono.pedir('GET','/api/bot/relatorio.xlsx?id='+c.id);assert.equal(x.status,200);assert.match(x.headers.get('content-type'),/spreadsheet/);
});


test('link e alcance declarados pelo criador só entram nos totais depois da conferência de autoria e marcações', async ctx => {
  const c = campanha({coleta:true}), id = perfil(c,'insights');
  bot.organizar(c,base);
  enviar(c,id);
  bot.agir(c,id,'aceitar',null,base);
  bot.agir(c,id,'confirmar',null,instanteNoDia(15));
  const p = bot.participante(c,id), url = 'https://www.instagram.com/p/FORADOFEED/';
  relatorio.indicar(c,p,{url,alcance:150});
  assert.equal(relatorio.relatorio(c).resumo.posts,0);
  assert.equal(relatorio.aguardandoConferencia(c.id).length,1);
  let autor = 'outrapessoa', chamadas = 0;
  ctx.mock.method(globalThis,'fetch',async alvo => {
    const u = new URL(alvo);
    if (u.pathname.endsWith('user-feed')) return Response.json({items:[],more_available:false});
    assert.equal(u.pathname,'/v1/raw/ig/media-info');
    assert.equal(u.searchParams.get('code'),'FORADOFEED');
    chamadas++;
    return Response.json({items:[{code:'FORADOFEED',user:{username:autor},taken_at:Date.parse(instanteNoDia(19))/1000,
      caption:{text:'Um batom #CasaTeste'},usertags:{in:[{user:{username:'casateste'}}]},like_count:8,comment_count:2}]});
  });
  process.env.MODASH_TOKEN='teste';ctx.after(()=>delete process.env.MODASH_TOKEN);
  await rotina.verificar(c,p,instanteNoDia(30));
  assert.equal(relatorio.relatorio(c).resumo.publicaram,0);
  autor = p.handle;
  await rotina.verificar(c,p,instanteNoDia(31));
  assert.equal(chamadas,2);
  const r = relatorio.relatorio(c);
  assert.equal(r.resumo.alcance_somado,150);
  assert.equal(r.resumo.interacoes,10);
  assert.equal(r.posts[0].fonte_alcance,'Insights informados pelo criador');
  assert.equal(relatorio.aguardandoConferencia(c.id).length,0);
  relatorio.indicar(c,p,{url,alcance:200});
  assert.equal(relatorio.relatorio(c).resumo.alcance_somado,200);
});

test('cota de leitura e pausa sobrevivem no banco e não convertem falta de acesso em resultado zero', async ctx => {
  const c = campanha({coleta:true}), id = perfil(c,'quotateste');
  bot.organizar(c,base); enviar(c,id); bot.agir(c,id,'aceitar',null,base); bot.agir(c,id,'confirmar',null,instanteNoDia(15));
  const chamada = ctx.mock.method(globalThis,'fetch', () => { throw new Error('a cota deveria impedir a leitura'); });
  process.env.MODASH_TOKEN='teste'; process.env.BOT_LIMITE_LEITURAS_DIA='0';
  ctx.after(()=>{ delete process.env.MODASH_TOKEN; delete process.env.BOT_LIMITE_LEITURAS_DIA; });
  const r = await rotina.rodar(c.id,instanteNoDia(30));
  assert.equal(chamada.mock.callCount(),0);
  assert.ok(r.avisos.length);
  assert.equal(bot.participante(c,id).checado_em,null);
  assert.equal(relatorio.relatorio(c).resumo.alcance_somado,null);
});
