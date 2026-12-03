'use strict';
// Confere a sintaxe de cada script do painel antes de o servidor subir.
//
// Existe por causa de um caso real na origem: um erro de sintaxe no script do
// painel derruba a página inteira em silêncio. O servidor responde 200, o HTML
// chega e nenhuma função existe.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const pasta = path.join(__dirname, 'public');
let falhou = false;
for (const diretorio of [pasta, path.join(pasta, 'demonstracao')]) {
  for (const nome of fs.readdirSync(diretorio).filter(x => x.endsWith('.js'))) {
    const arquivo = path.join(diretorio, nome);
    const relativo = path.relative(pasta, arquivo);
    try {
      execFileSync(process.execPath, ['--check', arquivo], { stdio: 'pipe' });
      console.log('Painel: ' + relativo + ' com sintaxe OK');
    } catch (e) {
      falhou = true;
      console.error('Painel QUEBRADO em ' + relativo + ':\n' + String(e.stderr || '').split('\n').slice(0, 6).join('\n'));
    }
  }
  const html = fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8');
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
    falhou = true;
    console.error('Painel: ' + path.relative(pasta, path.join(diretorio, 'index.html')) + ' tem script inline, bloqueado pela política de conteúdo.');
  }
}
if (falhou) process.exit(1);
