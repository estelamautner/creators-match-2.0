'use strict';
// Primeira instalação: cria o primeiro admin pelo navegador.
//
// Existe porque, no Railway, `railway run` roda o comando na máquina de quem
// digita, com as variáveis do serviço, e não dentro do container: o usuário
// iria para um banco local, e não para o volume do servidor.
//
// Enquanto não há nenhum usuário, o servidor sorteia um código de uso único
// a cada boot e o escreve no log, que só quem tem acesso ao projeto no
// Railway lê. Quem tiver o código cria o primeiro admin; depois disso a
// rota não aceita mais nada. A senha nunca passa por variável nem por log.
// O código mora só na memória de propósito: reiniciar sorteia outro, e ele
// não vale nada depois do primeiro usuário.

const crypto = require('crypto');
const { contar, evento } = require('./db');
const sessao = require('./sessao');
const { erro } = require('./http');

let codigo = null;
let erros = 0;
const MAX_ERROS = 8;

const sortear = () => { codigo = crypto.randomBytes(6).toString('hex'); erros = 0; return codigo; };
const precisa = () => contar('usuarios') === 0;

/** Chamado no boot: devolve o código para o log, ou null se já há usuário. */
function iniciar() { return precisa() ? sortear() : (codigo = null); }

function criarPrimeiroAdmin({ codigo: enviado, nome, email, senha, assinatura }) {
  if (!precisa()) throw erro(409, 'O sistema já tem usuário. Entre com o seu e-mail e senha.');
  if (!codigo) sortear();
  const a = Buffer.from(String(enviado || '').trim().toLowerCase()), b = Buffer.from(codigo);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    // Muitas tentativas erradas trocam o código: chutar não compensa.
    if (++erros >= MAX_ERROS) { sortear(); console.log('  Código de instalação trocado depois de ' + MAX_ERROS + ' erros: ' + codigo); }
    throw erro(403, 'Código de instalação errado. Ele está no log do servidor.');
  }
  const id = sessao.criarUsuario({ nome, email, senha, assinatura, papel: 'admin' });
  codigo = null;
  evento(id, 'usuario', 'usuario', id, 'primeiro admin criado pela instalação');
  return id;
}

module.exports = { iniciar, precisa, criarPrimeiroAdmin };
