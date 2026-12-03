'use strict';
// Datas de negócio no fuso de Brasília.
//
// O painel de origem gravava a data do toque em UTC: um envio às 22h ficava
// com a data do dia seguinte, e o prazo de follow-up vencia um dia antes do
// certo. Aqui toda data de calendário (AAAA-MM-DD) passa por dataBR, e só o
// instante exato (para ordenar eventos) fica em ISO UTC.

const FUSO = 'America/Sao_Paulo';
const FORMATO = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Data de calendário em Brasília, no formato AAAA-MM-DD. */
function dataBR(quando = new Date()) {
  return FORMATO.format(quando instanceof Date ? quando : new Date(quando));
}

const agoraISO = () => new Date().toISOString();

/** Dias de calendário entre duas datas AAAA-MM-DD (b menos a). */
function diasEntre(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
}

/** Soma n dias a uma data AAAA-MM-DD. */
function somarDias(data, n) {
  return new Date(Date.parse(data + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}

module.exports = { FUSO, dataBR, agoraISO, diasEntre, somarDias };
