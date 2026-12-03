'use strict';
// Ambiente de teste. Tem que ser o primeiro require de cada arquivo de teste:
// o banco abre no primeiro require de lib/db, e aqui ele vai para uma pasta
// temporária. Nenhum teste toca a internet: o fetch global recusa tudo o que
// não é localhost, e as chamadas ao modelo vão para o simulador.

const fs = require('fs');
const os = require('os');
const path = require('path');

const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'creator-match-teste-'));
process.env.DATA_DIR = PASTA;
process.env.SEGREDO_SESSAO = 'segredo-so-de-teste-' + 'x'.repeat(24);
process.env.ANTHROPIC_API_KEY = 'sk-ant-chave-falsa-de-teste';
process.env.ROTINA_H = '0';

const fetchOriginal = globalThis.fetch;
let tratadorExterno = null;

/** Liga o simulador (ou outro tratador) para tudo o que não é localhost. */
function instalarRede(tratador) { tratadorExterno = tratador; }

globalThis.fetch = async (url, opcoes) => {
  const alvo = new URL(typeof url === 'string' ? url : url.url);
  if (/^(127\.0\.0\.1|localhost)$/.test(alvo.hostname)) return fetchOriginal(url, opcoes);
  if (tratadorExterno) return tratadorExterno(alvo, opcoes || {});
  throw new Error('teste sem internet: tentou ' + alvo.href);
};

async function subirServidor() {
  const { criarServidor } = require('../servidor');
  const s = criarServidor();
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  return { base: 'http://127.0.0.1:' + s.address().port, fechar: () => new Promise(r => s.close(r)) };
}

/** Cliente HTTP com cookie, como o navegador. */
function cliente(base, opcoes = {}) {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; },
    async pedir(metodo, caminho, corpo, cabecalhos = {}) {
      const h = { ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(opcoes.cabecalhos || {}), ...cabecalhos };
      const r = await fetchOriginal(base + caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0];
      const tipo = r.headers.get('content-type') || '';
      const dados = tipo.includes('json') ? await r.json() : await r.text();
      return { status: r.status, dados, headers: r.headers };
    }
  };
}

let seq = 0;
function criarUsuario(dados = {}) {
  seq++;
  const sessao = require('../lib/sessao');
  const u = { nome: 'Pessoa ' + seq, email: `pessoa${seq}@teste.com`, papel: 'admin', senha: 'senha-de-teste-123', assinatura: 'Pessoa ' + seq + ', da Agência Teste', ...dados };
  u.id = sessao.criarUsuario(u);
  return u;
}

async function entrar(base, u) {
  const c = cliente(base);
  const r = await c.pedir('POST', '/api/login', { email: u.email, senha: u.senha });
  if (r.status !== 200) throw new Error('login falhou: ' + JSON.stringify(r.dados));
  return c;
}

module.exports = { PASTA, instalarRede, fetchOriginal, subirServidor, cliente, criarUsuario, entrar };
