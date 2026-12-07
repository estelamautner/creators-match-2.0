'use strict';

const { estadoLer, estadoGravar, lerJson, transacao } = require('../lib/db');
const { erro } = require('../lib/http');

const ROTA = '/api/demonstracao/estado';
const chave = usuario => 'demonstracao:' + usuario.id;
const texto = (valor, maximo) => typeof valor === 'string' && valor.length <= maximo;
const objeto = valor => valor != null && Object.getPrototypeOf(valor) === Object.prototype;
const id = valor => typeof valor === 'string' && /^[a-z0-9-]{1,40}$/.test(valor);
const metrica = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 1_000_000_000;
const formato = valor => ['produto', 'servico'].includes(valor);

function conviteValido(convite) {
  return objeto(convite) && formato(convite.kind) &&
    ['waiting', 'accepted', 'declined', 'no_reply'].includes(convite.response) &&
    texto(convite.message, 700) && texto(convite.sender, 53) &&
    (convite.score === undefined || (Number.isInteger(convite.score) && convite.score >= 0 && convite.score <= 100)) &&
    (convite.fulfillment === undefined || (
      convite.response === 'accepted' &&
      ['started', 'confirmed'].includes(convite.fulfillment) &&
      texto(convite.fulfillmentAt, 30) && Number.isFinite(Date.parse(convite.fulfillmentAt))
    )) &&
    (convite.post === undefined || (
      convite.fulfillment === 'confirmed' && objeto(convite.post) &&
      ['posted', 'none'].includes(convite.post.state) &&
      metrica(convite.post.views) && metrica(convite.post.interactions)
    ));
}

function campanhaValida(campanha) {
  if (!objeto(campanha) || !id(campanha.id) || !formato(campanha.kind)) return false;
  if (!texto(campanha.name, 72) || !texto(campanha.company, 72) ||
      !texto(campanha.handle, 53) || !texto(campanha.reward, 150) ||
      (campanha.briefing !== undefined && !texto(campanha.briefing, 6000)) ||
      !texto(campanha.topic, 30) || !texto(campanha.city, 40) ||
      !['', 'Instagram', 'TikTok'].includes(campanha.network) ||
      ![5000, 10000, 20000, 30000].includes(campanha.max)) return false;
  if (!Array.isArray(campanha.selected) || !campanha.selected.every(id) || !objeto(campanha.invites)) return false;
  return Object.entries(campanha.invites).every(([criador, convite]) => id(criador) && conviteValido(convite));
}

function estadoValido(estado) {
  if (!objeto(estado) || !Array.isArray(estado.campaigns) || !estado.campaigns.every(campanhaValida)) return false;
  const ids = new Set(estado.campaigns.map(campanha => campanha.id));
  return ids.size === estado.campaigns.length && ids.has(estado.active);
}

const ler = usuario => lerJson(estadoLer(chave(usuario)), { versao: 0, estado: null });

module.exports = {
  ['GET ' + ROTA]: ({ usuario }) => ler(usuario),
  ['PUT ' + ROTA]: {
    limiteCorpo: 1024 * 1024,
    fn: ({ corpo, usuario }) => {
      const { versao, estado } = corpo || {};
      if (!Number.isSafeInteger(versao) || versao < 0 || !estadoValido(estado)) {
        throw erro(400, 'Estado da demonstração inválido.');
      }
      return transacao(() => {
        if (ler(usuario).versao !== versao) throw erro(409, 'A demonstração foi atualizada em outra sessão.');
        const proxima = versao + 1;
        estadoGravar(chave(usuario), JSON.stringify({ versao: proxima, estado }));
        return { versao: proxima };
      });
    }
  }
};
