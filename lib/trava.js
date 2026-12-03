'use strict';
// TRAVA TOTAL: quando o gasto com o Claude chega ao teto, trava tudo. Nada
// mais é lido, classificado nem gerado. Herdada da origem.
//
// Vai além do teto do orçamento:
//   - toda saída do servidor para a internet é recusada, pelo fetch global
//     (instalarBloqueio), inclusive a de módulo escrito depois;
//   - nenhuma rodada começa (rotas marcadas com trava respondem 423);
//   - rodada que estiver no meio para no próximo passo, sem gravar nada
//     (leitura recusada não pode virar "leitura falhou").
//
// Liga quando o gasto real chega ao teto, ou quando uma chamada é recusada e
// sobra menos de US$ 0,25. Fica gravada no banco: deploy e reinício não
// destravam. Destrava aumentando TETO_GASTO_USD acima do teto em que travou.
//
// Continua funcionando: ver, editar, decidir, abrir convites já escritos,
// exportar e baixar backup.

const { estadoLer, estadoGravar } = require('./db');
const orcamento = require('./orcamento');
const { erro: erroHttp } = require('./http');

const CHAVE = 'trava_total';
let gravada;
try { gravada = JSON.parse(estadoLer(CHAVE) || 'null'); } catch { gravada = null; }

function ativa() {
  if (gravada) {
    if (orcamento.teto() > gravada.teto) { gravada = null; estadoGravar(CHAVE, 'null'); }
    else return true;
  }
  const s = orcamento.situacao();
  if (s.usd >= orcamento.teto() - 0.01 || orcamento.semVerba()) {
    gravada = { em: new Date().toISOString(), usd: s.usd, teto: orcamento.teto() };
    estadoGravar(CHAVE, JSON.stringify(gravada));
    console.log(`  [TRAVA TOTAL] Gasto com o Claude em US$ ${s.usd.toFixed(2)} de US$ ${orcamento.teto().toFixed(2)}: nada mais é lido nem gerado.`);
    return true;
  }
  return false;
}

const estado = () => (ativa() ? { ativa: true, ...gravada } : { ativa: false });

function erro() {
  const e = erroHttp(423, `TRAVA TOTAL: o gasto com o Claude chegou ao teto de US$ ${orcamento.teto().toFixed(2)}. `
    + 'Nada mais é lido nem gerado. Para destravar, aumente TETO_GASTO_USD.');
  e.trava = true;
  return e;
}

/** Embrulha o fetch global: com a trava ligada, só localhost passa. */
function instalarBloqueio() {
  if (globalThis.fetch && globalThis.fetch.__comTrava) return;
  const original = globalThis.fetch;
  const comTrava = (url, opcoes) => {
    if (ativa()) {
      let host = '';
      try { host = new URL(typeof url === 'string' ? url : url.url || String(url)).hostname; } catch {}
      if (!/^(localhost|127\.0\.0\.1|::1)$/.test(host)) return Promise.reject(erro());
    }
    return original(url, opcoes);
  };
  comTrava.__comTrava = true;
  globalThis.fetch = comTrava;
}

module.exports = { ativa, estado, erro, instalarBloqueio };
