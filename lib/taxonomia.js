'use strict';
// Taxonomia fechada e versionada de nichos.
//
// Fechada porque o match compara rótulos: "moda sustentável" e "slow fashion"
// têm que cair no mesmo nicho, senão o filtro deixa gente de fora. Versionada
// porque mudar a lista muda o que cada rótulo quer dizer: perfil classificado
// numa versão antiga é reclassificado aos poucos.
//
// Fora da taxonomia, de propósito: religião, política, condição de saúde,
// orientação sexual, origem étnica. São dados pessoais sensíveis pela LGPD, e
// rotular um criador por eles diria algo sobre a pessoa, não sobre o conteúdo.
//
// `palavras` serve ao pré-filtro grátis (lib/prefiltro.js) e à semente.
// `vizinhos` serve ao afrouxamento: quando faltam nomes, o painel mostra
// quantos entrariam aceitando um nicho vizinho.

const VERSAO = 2;

const NICHOS = [
  { id: 'moda', nome: 'Moda e estilo', vizinhos: ['moda_sustentavel', 'moda_plus', 'beleza'],
    palavras: ['look', 'looks', 'moda', 'estilo', 'outfit', 'tendencia', 'tendencias', 'roupa', 'roupas', 'provador', 'vestido', 'jeans', 'acessorios', 'lookdodia', 'combinacao'] },
  { id: 'moda_sustentavel', nome: 'Moda sustentável', vizinhos: ['moda', 'sustentabilidade'],
    palavras: ['brecho', 'segunda mao', 'upcycling', 'slow fashion', 'slowfashion', 'moda consciente', 'modaconsciente', 'algodao organico', 'tecido organico', 'garimpo', 'roupa usada', 'customizacao', 'moda circular', 'reaproveitar roupa'] },
  { id: 'moda_plus', nome: 'Moda plus size', vizinhos: ['moda'],
    palavras: ['plus size', 'plussize', 'corpo real', 'curvas', 'tamanho grande', 'body positive', 'bodypositive'] },
  { id: 'beleza', nome: 'Beleza e maquiagem', vizinhos: ['skincare', 'cabelo', 'moda'],
    palavras: ['beleza', 'maquiagem', 'make', 'batom', 'sombra', 'delineado', 'paleta', 'rimel', 'tutorial de make', 'makeup', 'base liquida', 'blush'] },
  { id: 'skincare', nome: 'Skincare', vizinhos: ['beleza'],
    palavras: ['skincare', 'protetor solar', 'hidratante', 'serum', 'rotina de pele', 'limpeza de pele', 'vitamina c', 'acido hialuronico', 'pele oleosa', 'pele seca'] },
  { id: 'cabelo', nome: 'Cabelo', vizinhos: ['beleza'],
    palavras: ['cabelo', 'cachos', 'cacheada', 'crespo', 'finalizacao', 'hidratacao capilar', 'transicao capilar', 'coloracao', 'corte de cabelo', 'cronograma capilar'] },
  { id: 'fitness', nome: 'Fitness e treino', vizinhos: ['alimentacao_saudavel', 'esportes'],
    palavras: ['treino', 'academia', 'musculacao', 'corrida', 'cardio', 'hipertrofia', 'crossfit', 'pilates', 'agachamento', 'treino de perna', 'fitness'] },
  { id: 'alimentacao_saudavel', nome: 'Alimentação saudável', vizinhos: ['gastronomia', 'fitness'],
    palavras: ['receita fit', 'low carb', 'marmita', 'marmitas', 'proteina', 'lanche saudavel', 'comida de verdade', 'sem acucar', 'integral', 'cardapio da semana'] },
  { id: 'gastronomia', nome: 'Gastronomia e receitas', vizinhos: ['alimentacao_saudavel', 'viagem'],
    palavras: ['receita', 'receitas', 'cozinha', 'bolo', 'almoco', 'jantar', 'restaurante', 'sobremesa', 'chef', 'comidinha', 'massa caseira', 'forno'] },
  { id: 'viagem', nome: 'Viagem', vizinhos: ['gastronomia'],
    palavras: ['viagem', 'viagens', 'turismo', 'viajar', 'roteiro', 'destino', 'praia', 'hotel', 'mochilao', 'passagem', 'trilha', 'intercambio', 'pousada'] },
  { id: 'maternidade', nome: 'Maternidade e família', vizinhos: ['casa_decoracao'],
    palavras: ['maternidade', 'maternar', 'mamae', 'bebe', 'enxoval', 'rotina com filhos', 'vida de mae', 'papai', 'filhos', 'primeira infancia'] },
  { id: 'pets', nome: 'Pets', vizinhos: [],
    palavras: ['pet', 'pets', 'cachorro', 'gato', 'gatinho', 'filhote', 'racao', 'adestramento', 'petshop', 'vira-lata', 'tutor de pet'] },
  { id: 'games', nome: 'Games', vizinhos: ['tecnologia', 'humor'],
    palavras: ['game', 'games', 'gameplay', 'gamer', 'twitch', 'console', 'playstation', 'xbox', 'ranked', 'fps', 'partida', 'jogo novo', 'speedrun', 'live jogando'] },
  { id: 'tecnologia', nome: 'Tecnologia', vizinhos: ['games'],
    palavras: ['tecnologia', 'celular', 'smartphone', 'aplicativo', 'gadget', 'notebook', 'unboxing', 'review', 'inteligencia artificial', 'setup', 'fone bluetooth'] },
  { id: 'financas', nome: 'Finanças pessoais', vizinhos: ['carreira'],
    palavras: ['financas', 'dinheiro', 'investimento', 'investir', 'economizar', 'orcamento', 'renda extra', 'poupanca', 'tesouro direto', 'educacao financeira', 'planilha de gastos'] },
  { id: 'carreira', nome: 'Educação e carreira', vizinhos: ['financas', 'livros'],
    palavras: ['carreira', 'estudos', 'concurso', 'vestibular', 'enem', 'faculdade', 'produtividade', 'curriculo', 'entrevista de emprego', 'home office', 'rotina de estudos'] },
  { id: 'casa_decoracao', nome: 'Casa e decoração', vizinhos: ['maternidade', 'sustentabilidade', 'arte'],
    palavras: ['decoracao', 'decor', 'apartamento', 'organizacao', 'faca voce mesmo', 'diy', 'reforma', 'moveis', 'cantinho', 'casa nova', 'plantas em casa'] },
  { id: 'humor', nome: 'Humor e entretenimento', vizinhos: ['games', 'musica'],
    palavras: ['humor', 'comedia', 'meme', 'esquete', 'piada', 'react', 'trend', 'parodia', 'zoeira'] },
  { id: 'musica', nome: 'Música', vizinhos: ['humor'],
    palavras: ['musica', 'cover', 'cantando', 'violao', 'show', 'playlist', 'cancao', 'banda', 'composicao', 'ensaio'] },
  { id: 'esportes', nome: 'Esportes', vizinhos: ['fitness'],
    palavras: ['futebol', 'volei', 'basquete', 'skate', 'surf', 'campeonato', 'torcida', 'atleta', 'jogo do time', 'beach tennis'] },
  { id: 'sustentabilidade', nome: 'Sustentabilidade e meio ambiente', vizinhos: ['moda_sustentavel', 'casa_decoracao'],
    palavras: ['sustentabilidade', 'sustentavel', 'reciclagem', 'lixo zero', 'meio ambiente', 'compostagem', 'menos plastico', 'ecologico', 'consumo consciente', 'refil'] },
  { id: 'livros', nome: 'Livros e literatura', vizinhos: ['carreira'],
    palavras: ['livro', 'livros', 'leitura', 'resenha', 'autor', 'autora', 'romance', 'booktok', 'bookstagram', 'lendo'] },
  { id: 'arte', nome: 'Arte e artesanato', vizinhos: ['casa_decoracao'],
    palavras: ['arte', 'desenho', 'pintura', 'ilustracao', 'artesanato', 'croche', 'bordado', 'aquarela', 'ceramica', 'feito a mao'] },
  { id: 'automoveis', nome: 'Carros e motos', vizinhos: ['tecnologia'],
    palavras: ['carro', 'moto', 'automovel', 'motor', 'oficina', 'test drive', 'rodas', 'estrada', 'garagem', 'revisao do carro'] }
];

const POR_ID = new Map(NICHOS.map(n => [n.id, n]));
const IDS = NICHOS.map(n => n.id);

const nomeDe = id => (POR_ID.get(id) || {}).nome || id;
const existe = id => POR_ID.has(id);
const vizinhosDe = ids => [...new Set(ids.flatMap(id => (POR_ID.get(id) || {}).vizinhos || []))].filter(v => !ids.includes(v));

module.exports = { VERSAO, NICHOS, IDS, POR_ID, nomeDe, existe, vizinhosDe };
