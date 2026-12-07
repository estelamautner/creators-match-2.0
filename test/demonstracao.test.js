'use strict';

const ajuda = require('./ajuda');
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('a demonstração carrega seus arquivos e guarda campanhas por usuário', async t => {
  const servidor = await ajuda.subirServidor();
  t.after(servidor.fechar);
  const anonimo = ajuda.cliente(servidor.base);
  const destino = '/api/demonstracao/estado';

  const tela = await anonimo.pedir('GET', '/demonstracao/');
  assert.equal(tela.status, 200);
  assert.match(tela.dados, /Modo demonstração/);
  assert.equal((await anonimo.pedir('GET', '/demonstracao/app.js')).status, 200);
  assert.equal((await anonimo.pedir('GET', '/demonstracao/assets/avatar-1.webp')).headers.get('content-type'), 'image/webp');
  assert.equal((await anonimo.pedir('GET', destino)).status, 401);

  const pessoa = ajuda.criarUsuario();
  const primeira = await ajuda.entrar(servidor.base, pessoa);
  const segunda = await ajuda.entrar(servidor.base, ajuda.criarUsuario());
  const campanha = {
    id: 'brunch', name: 'Brunch', company: 'Café', handle: '@caferua', reward: 'Brunch',
    kind: 'servico', topic: 'Gastronomia', city: 'São Paulo', network: 'Instagram', max: 30000,
    selected: [],
    invites: {
      luiza: {
        response: 'accepted', message: 'Você topa?', sender: '@caferua', kind: 'servico',
        fulfillment: 'confirmed', fulfillmentAt: '2026-12-03T14:00:00.000Z',
        post: { state: 'posted', views: 300, interactions: 20 }
      }
    }
  };
  const estado = { active: campanha.id, campaigns: [campanha] };
  assert.equal((await primeira.pedir('PUT', destino, { versao: 0, estado: {} })).status, 400);
  assert.deepEqual((await primeira.pedir('PUT', destino, { versao: 0, estado })).dados, { versao: 1 });
  assert.equal((await primeira.pedir('PUT', destino, { versao: 0, estado })).status, 409);
  assert.deepEqual((await segunda.pedir('GET', destino)).dados, { versao: 0, estado: null });

  const reiniciado = await ajuda.subirServidor();
  t.after(reiniciado.fechar);
  const outraSessao = await ajuda.entrar(reiniciado.base, pessoa);
  assert.deepEqual((await outraSessao.pedir('GET', destino)).dados, { versao: 1, estado });
  campanha.briefing = 'Brunch com creators locais de gastronomia.';
  campanha.invites.luiza.score = 94;
  assert.deepEqual((await outraSessao.pedir('PUT', destino, { versao: 1, estado })).dados, { versao: 2 });
  assert.deepEqual((await primeira.pedir('GET', destino)).dados, { versao: 2, estado });
});
