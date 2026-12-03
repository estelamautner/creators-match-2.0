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
for (const f of fs.readdirSync(pasta).filter(x => x.endsWith('.js'))) {
  try {
    execFileSync(process.execPath, ['--check', path.join(pasta, f)], { stdio: 'pipe' });
    console.log('Painel: ' + f + ' com sintaxe OK');
  } catch (e) {
    falhou = true;
    console.error('Painel QUEBRADO em ' + f + ':\n' + String(e.stderr || '').split('\n').slice(0, 6).join('\n'));
  }
}
const html = fs.readFileSync(path.join(pasta, 'index.html'), 'utf8');
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
  falhou = true;
  console.error('Painel: index.html tem script inline. A política de conteúdo bloqueia: mova para public/app.js.');
}
if (falhou) process.exit(1);
