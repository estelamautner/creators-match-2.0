'use strict';
// Semente fictícia: 2 mil criadores inventados, com bio e posts em português,
// para construir, testar e demonstrar sem tocar em dado de ninguém. Até o
// jurídico do cliente liberar a base real, é só com isto que se trabalha
// (AGENTS.md, LGPD).
//
// Reproduz o caso de teste do brief: para "moda sustentável, de 1 mil a 25 mil
// seguidores, 30 nomes", servem 18; outros 5 estavam rotulados como moda
// sustentável, com nota alta, mas os posts recentes são de games; e há gente
// para cada afrouxamento (rótulo a conferir, acima da faixa, nicho vizinho)
// e para cada filtro duro (sem consentimento, não contatar, parado).
//
// Segurança: todo @ termina em _ficNNNN e todo e-mail é @exemplo.test, um
// domínio reservado que nunca entrega. E o painel nunca abre aplicativo para
// criador de origem "semente" (lib/convites.js): um telefone inventado pode
// ser de alguém.

const { db, agora, transacao, evento } = require('./db');
const { dataBR, somarDias } = require('./datas');
const taxonomia = require('./taxonomia');
const criadores = require('./criadores');

function sorteador(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOMES = ['Ana', 'Beatriz', 'Bruna', 'Camila', 'Carla', 'Clara', 'Daniela', 'Eduarda', 'Fernanda', 'Gabriela', 'Helena', 'Isabela',
  'Juliana', 'Larissa', 'Laura', 'Letícia', 'Luana', 'Mariana', 'Marina', 'Natália', 'Paula', 'Rafaela', 'Renata', 'Sofia', 'Tatiane',
  'Vanessa', 'Vitória', 'Yasmin', 'André', 'Bruno', 'Caio', 'Daniel', 'Diego', 'Eduardo', 'Felipe', 'Gabriel', 'Gustavo', 'Henrique',
  'Igor', 'João', 'Lucas', 'Marcelo', 'Mateus', 'Pedro', 'Rafael', 'Rodrigo', 'Thiago', 'Vinícius'];
const SOBRENOMES = ['Almeida', 'Alves', 'Andrade', 'Barbosa', 'Barros', 'Cardoso', 'Carvalho', 'Castro', 'Costa', 'Dias', 'Duarte',
  'Fernandes', 'Ferreira', 'Freitas', 'Gomes', 'Lima', 'Lopes', 'Machado', 'Martins', 'Melo', 'Mendes', 'Monteiro', 'Moraes', 'Moreira',
  'Nascimento', 'Nunes', 'Oliveira', 'Pereira', 'Pinto', 'Ramos', 'Reis', 'Ribeiro', 'Rocha', 'Santos', 'Silva', 'Souza', 'Teixeira', 'Vieira'];
const CIDADES = [['São Paulo', 'SP', '11'], ['Campinas', 'SP', '19'], ['Rio de Janeiro', 'RJ', '21'], ['Belo Horizonte', 'MG', '31'],
  ['Curitiba', 'PR', '41'], ['Porto Alegre', 'RS', '51'], ['Florianópolis', 'SC', '48'], ['Salvador', 'BA', '71'], ['Recife', 'PE', '81'],
  ['Fortaleza', 'CE', '85'], ['Brasília', 'DF', '61'], ['Goiânia', 'GO', '62'], ['Vitória', 'ES', '27'], ['Belém', 'PA', '91'],
  ['Manaus', 'AM', '92'], ['Natal', 'RN', '84']];

// Duas frases por post: uma do nicho e um fecho comum, para a legenda soar
// como gente e o idioma ser reconhecido.
const FRASES = {
  moda: ['Look do dia com jeans e camisa branca, a combinação que nunca falha.', 'Provador da semana: três vestidos, qual você escolhe?', 'Tendência de verão que eu uso de verdade no dia a dia.', 'Acessórios que mudam qualquer look básico.'],
  moda_sustentavel: ['Garimpo de hoje no brechó: um blazer de lã por um preço justo.', 'Slow fashion na prática: montei dez looks com as mesmas peças.', 'Upcycling da semana: transformei uma camisa antiga em cropped.', 'Moda consciente começa no armário: o que aprendi comprando segunda mão.', 'Algodão orgânico vale a pena? Testei por um mês e conto aqui.', 'Customização de jeans usado, passo a passo para você fazer em casa.'],
  moda_plus: ['Plus size com estilo: três looks de trabalho para corpo real.', 'Body positive é se vestir para você, não para a régua.', 'Achados de tamanho grande que vestem bem as curvas.', 'Provador plus size da semana, sem filtro.'],
  beleza: ['Maquiagem leve para o trabalho em cinco minutos.', 'Testei a paleta nova: sombras que valem cada centavo.', 'Delineado gatinho para iniciantes, tutorial de make.', 'Batom vermelho para todos os tons, o meu teste.'],
  skincare: ['Minha rotina de pele da manhã com protetor solar.', 'Sérum de vitamina C: o que mudou na minha pele em um mês.', 'Hidratante para pele oleosa que não pesa.', 'Limpeza de pele em casa, o passo a passo seguro.'],
  cabelo: ['Finalização de cachos que dura três dias.', 'Cronograma capilar simples para quem não tem tempo.', 'Transição capilar: seis meses de diário.', 'Hidratação capilar caseira com o que tem na cozinha.'],
  fitness: ['Treino de perna completo na academia, salva aí.', 'Corrida de dez quilômetros hoje, meu ritmo e o cardio.', 'Musculação para iniciantes: os erros que eu cometi.', 'Pilates em casa para quem tem pouco tempo.'],
  alimentacao_saudavel: ['Marmitas da semana em uma hora, cardápio da semana completo.', 'Lanche saudável para levar para o trabalho.', 'Receita fit de panqueca de banana sem açúcar.', 'Comida de verdade com proteína e pouco gasto.'],
  gastronomia: ['Receita de bolo de cenoura com cobertura que não falha.', 'Almoço de domingo: massa caseira do zero.', 'Restaurante novo no centro, vale a visita?', 'Sobremesa de três ingredientes para o jantar.'],
  viagem: ['Roteiro de três dias na praia gastando pouco.', 'Pousada escondida com vista para o mar, o destino da vez.', 'Mochilão pela América do Sul: o que levar.', 'Trilha com cachoeira a duas horas da cidade.'],
  maternidade: ['Rotina com filhos pequenos: o que funciona aqui em casa.', 'Enxoval do bebê sem gastar demais.', 'Vida de mãe que trabalha fora, sem romantizar.', 'Primeira infância: brincadeiras simples para fazer hoje.'],
  pets: ['Meu cachorro aprendeu um truque novo com adestramento positivo.', 'Gatinho novo em casa: os primeiros dias.', 'Ração ou comida natural para pet? Minha experiência.', 'Filhote adotado, a história dele.'],
  games: ['Gameplay nova no canal: ranked até o amanhecer.', 'Live jogando o jogo novo hoje às 20h.', 'Setup gamer atualizado: o que mudou no console.', 'Partida insana de FPS, assiste até o fim.', 'Top cinco games indie que pouca gente está jogando.'],
  tecnologia: ['Unboxing do celular novo e primeiras impressões.', 'Review do notebook para estudar e trabalhar.', 'Aplicativos que organizam a minha semana.', 'Inteligência artificial no dia a dia: como eu uso.'],
  financas: ['Planilha de gastos simples para organizar o mês.', 'Como comecei a investir com pouco dinheiro.', 'Renda extra: o que deu certo e o que não deu.', 'Tesouro direto explicado sem enrolação.'],
  carreira: ['Rotina de estudos para concurso que eu sigo.', 'Currículo que chama atenção: o que mudar hoje.', 'Produtividade no home office sem neura.', 'Entrevista de emprego: as perguntas que mais caem.'],
  casa_decoracao: ['Decoração do apartamento alugado sem furar parede.', 'Organização da cozinha em uma tarde.', 'Faça você mesmo: prateleira com madeira reaproveitada.', 'Cantinho de leitura com plantas em casa.'],
  humor: ['Esquete nova: quando a reunião podia ser um e-mail.', 'React aos comentários mais engraçados da semana.', 'Paródia da trend do momento.', 'Meme da segunda-feira, quem nunca.'],
  musica: ['Cover acústico no violão, pedido de vocês.', 'Ensaio da banda para o show de sábado.', 'Playlist da semana com o que estou ouvindo.', 'Composição nova, primeira parte.'],
  esportes: ['Torcida lotada no campeonato de vôlei de praia.', 'Treino de skate na pista nova do bairro.', 'Futebol de várzea com os amigos, o gol do dia.', 'Beach tennis para iniciantes.'],
  sustentabilidade: ['Lixo zero em casa: um mês separando tudo.', 'Compostagem em apartamento é possível, mostro como.', 'Menos plástico na rotina: trocas que eu fiz.', 'Consumo consciente no mercado, minha lista.'],
  livros: ['Resenha do romance que li em dois dias.', 'Leitura do mês e o que achei da autora.', 'Livros para quem quer voltar a ler.', 'Bookstagram: minha estante organizada por cor.'],
  arte: ['Aquarela de hoje: paisagem em vinte minutos.', 'Crochê para iniciantes, ponto baixo.', 'Ilustração digital do começo ao fim.', 'Cerâmica feita à mão no ateliê.'],
  automoveis: ['Test drive do carro elétrico compacto.', 'Revisão do carro: o que a oficina não te conta.', 'Viagem de moto pela estrada da serra.', 'Garagem organizada e rodas novas.']
};
const FECHOS = ['Conta aqui o que você achou.', 'Salva para ver depois.', 'Me fala se você faria igual.', 'Hoje tem mais nos stories.', 'Comenta que eu respondo todo mundo.'];
const HASHTAGS = {
  moda: '#lookdodia #moda #estilo', moda_sustentavel: '#brecho #slowfashion #modaconsciente', moda_plus: '#plussize #corporeal #bodypositive',
  beleza: '#maquiagem #make #beleza', skincare: '#skincare #rotinadepele', cabelo: '#cachos #cabelo', fitness: '#treino #academia #fitness',
  alimentacao_saudavel: '#comidadeverdade #marmitas', gastronomia: '#receitas #cozinha', viagem: '#viagem #roteiro', maternidade: '#maternidade #vidademae',
  pets: '#pets #cachorro', games: '#games #gamer #gameplay', tecnologia: '#tecnologia #review', financas: '#financas #educacaofinanceira',
  carreira: '#carreira #estudos', casa_decoracao: '#decoracao #casa', humor: '#humor #meme', musica: '#musica #cover', esportes: '#esportes #futebol',
  sustentabilidade: '#sustentabilidade #lixozero', livros: '#livros #bookstagram', arte: '#arte #aquarela', automoveis: '#carros #moto'
};

const MARCA_REFERENCIA = { nome: 'Verde Trama', arroba: '@verdetrama' };

function gerar({ hoje = dataBR(), semente = 20261126 } = {}) {
  const r = sorteador(semente);
  const entre = (a, b) => Math.floor(a + r() * (b - a + 1));
  const um = lista => lista[Math.floor(r() * lista.length)];
  const lista = [];
  let n = 0;

  function novo(o) {
    n++;
    const nome = um(NOMES), sobrenome = um(SOBRENOMES);
    const [cidade, uf, ddd] = um(CIDADES);
    const base = (nome + sobrenome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const handle = `${base}_fic${String(n).padStart(4, '0')}`;
    const seguidores = o.seguidores ?? entre(1200, 24000);
    const faixa = seguidores <= 10000 ? [2.2, 7.5] : seguidores <= 25000 ? [1.6, 5.5] : [1.1, 3.8];
    const eng = o.engajamento ?? Math.round((faixa[0] + r() * (faixa[1] - faixa[0])) * 100) / 100;
    const c = {
      handle, nome: `${nome} ${sobrenome}`, cidade, uf, seguidores, engajamento_pct: eng,
      email: `${handle}@exemplo.test`, whatsapp: r() < 0.6 ? `55${ddd}90000${String(entre(0, 9999)).padStart(4, '0')}` : '',
      escopo_ia: o.escopo_ia ?? 1, escopo_contato: o.escopo_contato ?? 1, nao_contatar: o.nao_contatar ?? 0,
      consentimento_em: somarDias(hoje, -entre(30, 400)),
      bio: `${um(FRASES[o.nicho]).split(':')[0]}. ${cidade}.`,
      posts: [], rotulos: o.rotulos || [], classificado_dias: o.classificado_dias, grupo: o.grupo || 'geral'
    };
    // Posts: `blocos` diz quantos posts de cada nicho e a idade de cada um.
    let k = 0;
    for (const b of o.posts) {
      for (let i = 0; i < b.qtd; i++) {
        k++;
        const idade = b.idade[0] + Math.floor((b.idade[1] - b.idade[0]) * (i + 1) / (b.qtd + 1));
        const marca = b.marca && i === 0;
        const legenda = marca
          ? `Parceria com a ${MARCA_REFERENCIA.arroba}: ${um(FRASES[b.nicho]).toLowerCase()} ${um(FECHOS)}`
          : `${um(FRASES[b.nicho])} ${um(FECHOS)}`;
        const curt = Math.max(5, Math.round(seguidores * eng / 100 * (0.7 + r() * 0.6)));
        c.posts.push({ post_id: `${handle}_p${String(k).padStart(2, '0')}`, publicado_em: somarDias(hoje, -idade), legenda,
          hashtags: HASHTAGS[b.nicho] + (marca ? ' #publi' : ''), mencoes: marca ? MARCA_REFERENCIA.arroba : '', publi: marca && b.publi ? 1 : 0,
          curtidas: curt, comentarios: Math.round(curt * (0.03 + r() * 0.05)), tipo: um(['reels', 'carrossel', 'foto']), nicho: b.nicho });
      }
    }
    lista.push(c);
    return c;
  }

  const rot = (nicho, conf) => ({ nicho, confianca: conf });
  const recente = (nicho, qtd = 12, extra = {}) => [{ nicho, qtd, idade: [1, 50], ...extra }];

  // O caso do brief: moda sustentável, de 1 mil a 25 mil seguidores.
  for (let i = 0; i < 18; i++) {
    const marca = i < 5;
    novo({ grupo: 'serve', nicho: 'moda_sustentavel', classificado_dias: 5, rotulos: [rot('moda_sustentavel', entre(70, 92))],
      posts: [{ nicho: 'moda_sustentavel', qtd: 2, idade: [1, 4] }, { nicho: 'moda_sustentavel', qtd: 10, idade: [6, 55], marca, publi: i < 2 }] });
  }
  for (let i = 0; i < 5; i++) {
    novo({ grupo: 'mudou_para_games', nicho: 'moda_sustentavel', seguidores: entre(8000, 20000), engajamento: 5.4,
      classificado_dias: 120, rotulos: [rot('moda_sustentavel', entre(90, 95))],
      posts: [{ nicho: 'games', qtd: 9, idade: [1, 80] }, { nicho: 'moda_sustentavel', qtd: 3, idade: [130, 170], marca: true, publi: true }] });
  }
  for (let i = 0; i < 6; i++) {
    novo({ grupo: 'a_conferir', nicho: 'moda', classificado_dias: 10, rotulos: [rot('moda_sustentavel', entre(45, 58)), rot('moda', 72)],
      posts: [{ nicho: 'moda', qtd: 10, idade: [12, 60] }, { nicho: 'moda_sustentavel', qtd: 2, idade: [13, 40] }] });
  }
  for (let i = 0; i < 4; i++) {
    novo({ grupo: 'acima_da_faixa', nicho: 'moda_sustentavel', seguidores: entre(26000, 36000), classificado_dias: 8,
      rotulos: [rot('moda_sustentavel', entre(75, 88))], posts: [{ nicho: 'moda_sustentavel', qtd: 12, idade: [9, 60] }] });
  }
  for (let i = 0; i < 3; i++) {
    novo({ grupo: 'sem_consentimento_contato', nicho: 'moda_sustentavel', escopo_contato: 0, classificado_dias: 8,
      rotulos: [rot('moda_sustentavel', 85)], posts: [{ nicho: 'moda_sustentavel', qtd: 12, idade: [9, 60] }] });
  }
  for (let i = 0; i < 2; i++) {
    novo({ grupo: 'nao_contatar', nicho: 'moda_sustentavel', nao_contatar: 1, classificado_dias: 8,
      rotulos: [rot('moda_sustentavel', 86)], posts: [{ nicho: 'moda_sustentavel', qtd: 12, idade: [9, 60] }] });
  }
  for (let i = 0; i < 2; i++) {
    novo({ grupo: 'parado', nicho: 'moda_sustentavel', classificado_dias: 100,
      rotulos: [rot('moda_sustentavel', 84)], posts: [{ nicho: 'moda_sustentavel', qtd: 12, idade: [95, 200] }] });
  }
  for (let i = 0; i < 60; i++) {
    novo({ grupo: 'vizinho', nicho: 'moda', classificado_dias: 15, rotulos: [rot('moda', entre(70, 90))],
      posts: [{ nicho: 'moda', qtd: 12, idade: [16, 60] }] });
  }
  for (let i = 0; i < 25; i++) {
    novo({ grupo: 'vizinho', nicho: 'sustentabilidade', classificado_dias: 15, rotulos: [rot('sustentabilidade', entre(70, 90))],
      posts: [{ nicho: 'sustentabilidade', qtd: 12, idade: [16, 60] }] });
  }

  // O resto da base, em outros nichos. 300 ficam sem classificação, para a
  // demonstração da classificação.
  const outros = taxonomia.IDS.filter(id => !['moda_sustentavel', 'moda', 'sustentabilidade'].includes(id));
  let semClassificar = 0;
  while (lista.length < 2000) {
    const nicho = um(outros);
    const segundo = r() < 0.3 ? um(outros.filter(x => x !== nicho)) : null;
    const classificar = semClassificar >= 300 || r() < 0.83;
    if (!classificar) semClassificar++;
    const forte = r() < 0.15;
    const posts = segundo ? [{ nicho, qtd: 8, idade: [20, 90] }, { nicho: segundo, qtd: 4, idade: [21, 85] }] : [{ nicho, qtd: 12, idade: [20, 90] }];
    novo({
      nicho, seguidores: forte ? entre(25001, 60000) : entre(1000, 25000),
      engajamento: r() < 0.02 ? 16.5 : undefined,
      escopo_contato: r() < 0.03 ? 0 : 1, escopo_ia: r() < 0.02 ? 0 : 1, nao_contatar: r() < 0.01 ? 1 : 0,
      classificado_dias: classificar ? entre(10, 19) : undefined,
      rotulos: classificar ? [rot(nicho, entre(62, 94)), ...(segundo ? [rot(segundo, entre(40, 75))] : [])] : [],
      posts
    });
  }
  return lista;
}

/** Popula o banco com a semente. Recusa misturar com base real. */
function popular({ usuarioId = null, hoje = dataBR(), semente } = {}) {
  const reais = db.prepare("SELECT count(*) AS n FROM criadores WHERE origem != 'semente'").get().n;
  if (reais) throw Object.assign(new Error('A base já tem criadores reais: a semente fictícia não entra junto.'), { status: 409 });
  if (db.prepare("SELECT count(*) AS n FROM criadores WHERE origem = 'semente'").get().n) return { ja_existia: true };
  const lista = gerar({ hoje, semente });
  const ts = agora();
  const insC = db.prepare(`INSERT INTO criadores (handle, nome, cidade, uf, origem, consentimento_em, escopo_ia, escopo_contato, nao_contatar,
    email, whatsapp, seguidores, engajamento_pct, posts_total, bio, criado_em, atualizado_em)
    VALUES (?, ?, ?, ?, 'semente', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insP = db.prepare(`INSERT INTO posts (criador_id, post_id, publicado_em, legenda, hashtags, mencoes, publi, curtidas, comentarios, tipo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insN = db.prepare(`INSERT INTO criador_nichos (criador_id, nicho, confianca, prova, origem, versao_taxonomia, classificado_em)
    VALUES (?, ?, ?, ?, 'modelo', ?, ?)`);
  const grupos = {};
  transacao(() => {
    for (const c of lista) {
      const id = Number(insC.run(c.handle, c.nome, c.cidade, c.uf, c.consentimento_em, c.escopo_ia, c.escopo_contato, c.nao_contatar,
        c.email, c.whatsapp, c.seguidores, c.engajamento_pct, 80 + c.posts.length * 7, c.bio, ts, ts).lastInsertRowid);
      for (const p of c.posts) insP.run(id, p.post_id, p.publicado_em, p.legenda, p.hashtags, p.mencoes, p.publi, p.curtidas, p.comentarios, p.tipo);
      if (c.rotulos.length) {
        const quando = somarDias(hoje, -c.classificado_dias) + 'T12:00:00.000Z';
        for (const rt of c.rotulos) {
          const prova = c.posts.filter(p => p.nicho === rt.nicho && p.publicado_em <= quando.slice(0, 10)).slice(0, 3).map(p => p.post_id);
          insN.run(id, rt.nicho, rt.confianca, JSON.stringify(prova), taxonomia.VERSAO, quando);
        }
        db.prepare("UPDATE criadores SET classificado_em = ?, classificacao_status = 'ok', versao_taxonomia = ? WHERE id = ?").run(quando, taxonomia.VERSAO, id);
      }
      criadores.recalcularLeitura(id, hoje);
      criadores.reconstruirBusca(id);
      grupos[c.grupo] = (grupos[c.grupo] || 0) + 1;
    }
  });
  evento(usuarioId, 'semente', 'base', 0, `${lista.length} criadores fictícios`);
  return { criadores: lista.length, grupos };
}

/** Campanha de exemplo com o caso do brief, em rascunho. */
const CAMPANHA_EXEMPLO = {
  marca: MARCA_REFERENCIA.nome,
  titulo: 'Coleção cápsula de moda sustentável',
  briefing: 'A marca quer 30 criadores de moda sustentável, de 1 mil a 25 mil seguidores, para a coleção cápsula de verão.',
  criterios: { nichos: ['moda_sustentavel'], seguidores_min: 1000, seguidores_max: 25000, quantidade: 30,
    marcas_referencia: [MARCA_REFERENCIA.nome], concorrentes: ['Fast Moda Já'], prazo_resposta_dias: 4 },
  bloco: [
    'Campanha Verde Trama, coleção cápsula:',
    '· Entregáveis: 1 reels e 3 stories.',
    '· Cachê: R$ 800 por criador.',
    '· Publicação até 15/12/2026.',
    '· Exclusividade de 30 dias para marcas de moda.',
    '· Resposta até 4 dias depois deste convite.'
  ].join('\n')
};

module.exports = { gerar, popular, MARCA_REFERENCIA, CAMPANHA_EXEMPLO };
