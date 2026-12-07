'use strict';
// Creator Match: servidor HTTP nativo, um processo, rotas numa tabela.
//
// Arquitetura herdada do painel de prospecção de origem (ESPECIFICACAO, seção 13): sem
// framework, sem build, estado no banco, uma porta só para o modelo. O painel
// é servido em GET / e a API em /api/*. As rotas moram em rotas/, uma área por
// arquivo, e cada uma declara se é pública, o papel mínimo e se para com a
// trava total.

const http = require('http');
const fs = require('fs');
const path = require('path');
const db = require('./lib/db');
const sessao = require('./lib/sessao');
const trava = require('./lib/trava');
const orcamento = require('./lib/orcamento');
const { json, lerCorpo, cabecalhos, ehHttps, ipDe, erro } = require('./lib/http');

const PORTA = Number(process.env.PORT || 4700);
const PUBLICO = path.join(__dirname, 'public');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

// Arquivos do painel, lidos uma vez no boot.
function carregarEstaticos() {
  const m = new Map();
  function carregarPasta(pasta, prefixo) {
    for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
      const arquivo = path.join(pasta, entrada.name);
      const url = prefixo + '/' + entrada.name;
      if (entrada.isDirectory()) carregarPasta(arquivo, url);
      if (!entrada.isFile()) continue;
      const tipo = TIPOS[path.extname(entrada.name)];
      if (tipo) m.set(url, { tipo, corpo: fs.readFileSync(arquivo) });
    }
  }
  carregarPasta(PUBLICO, '');
  m.set('/', m.get('/index.html'));
  m.set('/demonstracao/', m.get('/demonstracao/index.html'));
  return m;
}

function carregarRotas() {
  const rotas = {};
  const dir = path.join(__dirname, 'rotas');
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js')).sort()) {
    for (const [chave, def] of Object.entries(require(path.join(dir, f)))) {
      if (rotas[chave]) throw new Error('rota repetida: ' + chave);
      rotas[chave] = typeof def === 'function' ? { fn: def } : def;
    }
  }
  return rotas;
}

function criarServidor() {
  const estaticos = carregarEstaticos();
  const rotas = carregarRotas();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const api = url.pathname.startsWith('/api/');
    cabecalhos(req, res, api);

    if (req.method === 'GET' && url.pathname === '/demonstracao') {
      res.writeHead(308, { location: '/demonstracao/' });
      return res.end();
    }
    if (req.method === 'GET' && estaticos.has(url.pathname)) {
      const e = estaticos.get(url.pathname);
      res.writeHead(200, { 'content-type': e.tipo });
      return res.end(e.corpo);
    }
    if (req.method === 'GET' && url.pathname === '/saude') {   // healthcheck do Railway
      return json(res, 200, { ok: true, criadores: db.contar('criadores') });
    }

    const chave = req.method + ' ' + url.pathname;
    const rota = rotas[chave];
    if (!rota) return json(res, 404, { erro: 'rota desconhecida' });

    const usuario = sessao.usuarioDaRequisicao(req);
    if (!rota.publica && !usuario) return json(res, 401, { erro: 'Entre com o seu e-mail e senha.' });
    if (rota.papel && !sessao.podePapel(usuario, rota.papel)) return json(res, 403, { erro: 'O seu papel não permite esta ação.' });
    // Rota que lê ou gera (chama o modelo) não começa com a trava total ligada.
    if (rota.trava && trava.ativa()) return json(res, 423, { erro: trava.erro().message, trava: true });

    try {
      let corpo = {};
      if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
        // Só JSON: um formulário de outro site não consegue mandar este tipo
        // sem passar pela checagem do navegador. Freio barato contra CSRF,
        // somado ao cookie SameSite=Lax.
        if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) throw erro(415, 'Envie JSON.');
        corpo = await lerCorpo(req, rota.limiteCorpo);
      }
      const saida = await rota.fn({ corpo, url, req, res, usuario, ip: ipDe(req), https: ehHttps(req) });
      // headersSent, não writableEnded: a rota de download escreve os
      // cabeçalhos e faz stream; responder de novo derrubava o processo na
      // origem a cada backup baixado.
      if (res.headersSent) return;
      json(res, 200, saida === undefined ? { ok: true } : saida);
    } catch (e) {
      if (!e.status || e.status >= 500) console.error('  [erro]', chave, (e && e.stack) || e);
      if (!res.headersSent) {
        json(res, e.status || 500, { erro: e.status && e.status < 500 ? e.message : (e.status ? e.message : 'Erro interno. Veja o log do servidor.'), ...(e.extra || {}) });
      }
    }
  });
}

// Um serviço de 24 horas: rotina de fundo que falha não pode derrubar o painel
// e levar junto a sessão de quem está trabalhando.
process.on('unhandledRejection', e => console.error('  [erro não tratado]', (e && e.stack) || e));
process.on('uncaughtException', e => console.error('  [exceção não tratada]', (e && e.stack) || e));

function iniciar() {
  sessao.segredo();   // em produção, sem SEGREDO_SESSAO, para aqui
  // Com a trava total ligada, nada sai para a internet, de nenhum módulo.
  trava.instalarBloqueio();
  require('./lib/rodada').reparar();
  const servidor = criarServidor();
  servidor.listen(PORTA, '0.0.0.0', () => {
    console.log('');
    console.log('  Creator Match em http://localhost:' + PORTA);
    console.log('  Dados em ' + db.ARQ);
    const usuarios = db.contar('usuarios');
    if (!usuarios) {
      console.log('  Nenhum usuário ainda. Abra o painel e crie o primeiro admin com este código de instalação: ' + require('./lib/instalacao').iniciar());
      console.log('  (o código vale uma vez, só enquanto não houver usuário, e muda a cada reinício)');
    }
    console.log('  ' + db.contar('criadores') + ' criadores na base');
    const o = orcamento.situacao();
    console.log(`  Gasto com o Claude: US$ ${o.usd.toFixed(2)} de US$ ${o.teto.toFixed(2)}` + (trava.ativa() ? ' (TRAVA TOTAL LIGADA)' : ''));
    console.log('');
    orcamento.verificarChave(process.env.MODELO_CLASSIFICACAO || 'claude-haiku-5-5')
      .then(c => console.log('  Chave do Claude: ' + (c.ok === true ? 'OK' : c.ok === false ? 'PROBLEMA' : 'indefinido') + ' · ' + c.motivo));
    require('./lib/rotina').agendar();
    require('./lib/bot-rotina').agendar();
  });
  return servidor;
}

if (require.main === module) iniciar();

module.exports = { criarServidor };
