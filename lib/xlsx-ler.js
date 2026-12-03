'use strict';
// Leitor mínimo de .xlsx, sem dependência: abre o zip com o zlib do Node e lê
// a primeira planilha (texto, número e texto compartilhado). Serve para a
// planilha que o cliente exporta da base; fórmula entra pelo valor calculado.

const zlib = require('zlib');

function entradasZip(buf) {
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error('arquivo não é um .xlsx válido');
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const arquivos = new Map();
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('índice do .xlsx corrompido');
    const metodo = buf.readUInt16LE(p + 10);
    const tamComp = buf.readUInt32LE(p + 20);
    const nNome = buf.readUInt16LE(p + 28), nExtra = buf.readUInt16LE(p + 30), nCom = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + nNome);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(inicio, inicio + tamComp);
    arquivos.set(nome, () => (metodo === 8 ? zlib.inflateRawSync(dados) : dados).toString('utf8'));
    p += 46 + nNome + nExtra + nCom;
  }
  return arquivos;
}

const entidades = s => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const textoDe = xml => [...String(xml).matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m => entidades(m[1])).join('');

function indiceColuna(ref) {
  const letras = /^[A-Z]+/.exec(ref)[0];
  let n = 0;
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** Linhas da primeira planilha, como listas de valores em texto. */
function lerLinhas(buf) {
  const zip = entradasZip(buf);
  const ler = nome => (zip.has(nome) ? zip.get(nome)() : '');
  const compartilhados = [...ler('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textoDe(m[1]));
  let caminho = 'xl/worksheets/sheet1.xml';
  const rid = /<sheet\b[^>]*r:id="([^"]+)"/.exec(ler('xl/workbook.xml'));
  if (rid) {
    const alvo = new RegExp('<Relationship\\b[^>]*Id="' + rid[1] + '"[^>]*Target="([^"]+)"').exec(ler('xl/_rels/workbook.xml.rels'));
    if (alvo) caminho = 'xl/' + alvo[1].replace(/^\/?xl\//, '');
  }
  const planilha = ler(caminho);
  if (!planilha) throw new Error('não achei a primeira planilha do .xlsx');
  const linhas = [];
  for (const m of planilha.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const linha = [];
    for (const c of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (/\br="([A-Z]+\d+)"/.exec(c[1]) || [])[1];
      if (!ref) continue;
      const tipo = (/\bt="([^"]+)"/.exec(c[1]) || [])[1] || '';
      const corpo = c[2] || '';
      let v = '';
      if (tipo === 's') v = compartilhados[Number((/<v>([\s\S]*?)<\/v>/.exec(corpo) || [])[1])] ?? '';
      else if (tipo === 'inlineStr') v = textoDe(corpo);
      else v = entidades((/<v>([\s\S]*?)<\/v>/.exec(corpo) || [])[1] ?? '');
      linha[indiceColuna(ref)] = v;
    }
    linhas.push(Array.from(linha, x => x ?? ''));
  }
  return linhas.filter(l => l.some(v => String(v).trim() !== ''));
}

module.exports = { lerLinhas };
