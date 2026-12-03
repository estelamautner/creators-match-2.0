'use strict';
// Cria usuário pelo terminal. É assim que nasce o primeiro admin:
//
//   node scripts/usuario.js criar --nome "Ana" --email ana@empresa.com --papel admin
//
// No Railway: railway run node scripts/usuario.js criar ...
// A senha é pedida no terminal, sem eco, e nunca passa por variável de
// ambiente nem por arquivo. Também aceita a senha pela entrada padrão (para
// automação), uma linha só.

const readline = require('readline');

function argumentos(lista) {
  const out = { _: [] };
  for (let i = 0; i < lista.length; i++) {
    if (lista[i].startsWith('--')) out[lista[i].slice(2)] = lista[i + 1], i++;
    else out._.push(lista[i]);
  }
  return out;
}

function pedirSenha(pergunta) {
  return new Promise(resolve => {
    if (!process.stdin.isTTY) {
      let d = '';
      process.stdin.on('data', c => { d += c; });
      process.stdin.on('end', () => resolve(d.split('\n')[0].trim()));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.includes(pergunta)) process.stdout.write(s); };
    rl.question(pergunta, s => { rl.close(); process.stdout.write('\n'); resolve(s.trim()); });
  });
}

async function principal() {
  const a = argumentos(process.argv.slice(2));
  if (a._[0] !== 'criar' || !a.nome || !a.email) {
    console.log('Uso: node scripts/usuario.js criar --nome "Nome" --email email@empresa.com [--papel vendedor|gestor|admin] [--assinatura "frase"]');
    process.exit(1);
  }
  const sessao = require('../lib/sessao');
  const senha = await pedirSenha('Senha (10 caracteres ou mais): ');
  try {
    const id = sessao.criarUsuario({ nome: a.nome, email: a.email, papel: a.papel || 'vendedor', senha, assinatura: a.assinatura || '' });
    console.log(`Usuário ${a.email} criado (id ${id}, papel ${a.papel || 'vendedor'}).`);
  } catch (e) {
    console.error('Não criei: ' + e.message);
    process.exit(1);
  }
}

principal();
