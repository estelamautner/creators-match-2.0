'use strict';
// Ajudantes de HTTP do servidor nativo: resposta JSON, leitura do corpo,
// cabeçalhos de segurança, IP do cliente, cookies e aparelho.

function erro(status, mensagem, extra) {
  const e = new Error(mensagem);
  e.status = status;
  if (extra) e.extra = extra;
  return e;
}

function json(res, status, corpo) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(corpo));
}

/** Corpo JSON até `limite` bytes. A importação da base usa o limite maior. */
function lerCorpo(req, limite = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const pedacos = [];
    let total = 0;
    req.on('data', c => {
      total += c.length;
      if (total > limite) { reject(erro(413, 'Corpo grande demais.')); req.destroy(); return; }
      pedacos.push(c);
    });
    req.on('end', () => {
      const texto = Buffer.concat(pedacos).toString('utf8');
      if (!texto) return resolve({});
      try { resolve(JSON.parse(texto)); } catch { reject(erro(400, 'JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

const ehHttps = req => req.headers['x-forwarded-proto'] === 'https';

// O painel não carrega nada de fora e não usa script inline: a política de
// conteúdo pode ser a mais fechada possível.
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; "
  + "frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

function cabecalhos(req, res, api) {
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  if (ehHttps(req)) res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
  if (api) res.setHeader('cache-control', 'no-store');
  else res.setHeader('content-security-policy', CSP);
}

// O IP vem do ÚLTIMO item do x-forwarded-for: é o que o proxy do Railway
// acrescenta. O primeiro item o cliente escreve e poderia forjar para fugir
// do freio de força bruta.
function ipDe(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : (req.socket && req.socket.remoteAddress) || '?';
}

function lerCookies(req) {
  const out = {};
  for (const par of String(req.headers.cookie || '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0) out[par.slice(0, i).trim()] = par.slice(i + 1).trim();
  }
  return out;
}

// Celular abre wa.me e mailto: (a composição do Gmail e o WhatsApp web não
// funcionam no navegador do celular). Decide pelo user agent da requisição.
const ehCelular = req => /Android|iPhone|iPad|iPod|Mobile/i.test(String(req.headers['user-agent'] || ''));

module.exports = { erro, json, lerCorpo, ehHttps, cabecalhos, ipDe, lerCookies, ehCelular };
