'use strict';
// Celular brasileiro confiável, vindo do painel de origem.
//
// A regra que não muda: sem confiança, sem número. Na origem, uma versão
// antiga fazia replace(/\D/g, '') em qualquer coisa, e o link
// wa.me/message/<token> virou o "telefone" 61, que não existe.

/** Telefone de um wa.me real (não o de /message/<token>, que é opaco). */
function deWaMe(txt) {
  const m = /wa\.me\/(?!message\/)(\d{10,15})\b/i.exec(txt || '');
  return m ? m[1] : '';
}

// Celular moderno: DDD (2 dígitos) + 9 + 8 dígitos, e o terceiro dígito é
// sempre 9. Um número de 11 dígitos com o terceiro dígito 5 passaria num
// teste só de tamanho e não é celular nenhum.
const pareceCelular = local11 => /^[1-9]{2}9\d{8}$/.test(local11);

// Celular no formato antigo, sem o 9 (DDD + 8 dígitos começando em 6 a 9):
// o WhatsApp não acha o número assim.
const SEM_NOVE = /^([1-9]{2})([6-9]\d{7})$/;

/** Prefixo 55 quando faltar, nono dígito quando faltar, e '' se não confiar. */
function normalizarBR(entrada) {
  const txt = String(entrada || '');
  const doLink = deWaMe(txt);
  if (/wa\.me\/message\//i.test(txt) && !doLink) return '';
  let n = (doLink || txt).replace(/\D/g, '');
  if (!n) return '';
  if (n.length === 12 && n.startsWith('55') && SEM_NOVE.test(n.slice(2))) n = '55' + n.slice(2).replace(SEM_NOVE, '$19$2');
  if (n.length === 10 && SEM_NOVE.test(n)) n = n.replace(SEM_NOVE, '$19$2');
  if (n.length === 11) return pareceCelular(n) ? '55' + n : '';
  if (n.length === 13 && n.startsWith('55')) return pareceCelular(n.slice(2)) ? n : '';
  return '';
}

module.exports = { normalizarBR, deWaMe };
