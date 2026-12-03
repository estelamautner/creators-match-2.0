'use strict';
// Usuários do time. Só o admin cria, desativa e troca papel; cada pessoa
// edita a própria assinatura e a própria senha.

const { db, evento, atualizar } = require('../lib/db');
const sessao = require('../lib/sessao');
const { erro } = require('../lib/http');

module.exports = {
  'GET /api/usuarios': {
    papel: 'vendedor',
    // O vendedor precisa da lista de gestores para escalar um nome.
    fn: ({ usuario }) => {
      const todos = db.prepare('SELECT * FROM usuarios ORDER BY nome').all().map(sessao.publico);
      return { usuarios: sessao.podePapel(usuario, 'admin') ? todos : todos.filter(u => u.ativo && u.papel !== 'vendedor') };
    }
  },

  'POST /api/usuarios': {
    papel: 'admin',
    fn: ({ corpo, usuario }) => {
      const id = sessao.criarUsuario(corpo);
      evento(usuario.id, 'usuario', 'usuario', id, `criado com papel ${corpo.papel || 'vendedor'}`);
      return { id };
    }
  },

  'PATCH /api/usuarios': {
    fn: ({ corpo, url, usuario }) => {
      const id = Number(url.searchParams.get('id'));
      const alvo = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
      if (!alvo) throw erro(404, 'Usuário não encontrado.');
      const admin = sessao.podePapel(usuario, 'admin');
      if (!admin && id !== usuario.id) throw erro(403, 'Você só pode editar o seu próprio usuário.');
      const campos = {};
      if (corpo.assinatura !== undefined) campos.assinatura = String(corpo.assinatura).trim().slice(0, 300);
      if (admin && corpo.nome !== undefined) campos.nome = String(corpo.nome).trim();
      if (admin && corpo.papel !== undefined) {
        if (!sessao.PAPEIS[corpo.papel]) throw erro(400, 'Papel inválido.');
        // Rebaixar a si mesmo podia deixar o sistema sem nenhum admin.
        if (id === usuario.id && corpo.papel !== usuario.papel) throw erro(400, 'Você não pode mudar o seu próprio papel: peça a outro admin.');
        campos.papel = corpo.papel;
      }
      if (admin && corpo.ativo !== undefined) {
        if (id === usuario.id && !corpo.ativo) throw erro(400, 'Você não pode desativar o seu próprio usuário.');
        campos.ativo = corpo.ativo ? 1 : 0;
      }
      atualizar('usuarios', id, campos, ['assinatura', 'nome', 'papel', 'ativo'], false);
      if (corpo.senha) sessao.trocarSenha(id, corpo.senha);
      const mudou = Object.keys(campos).concat(corpo.senha ? ['senha'] : []);
      if (mudou.length) evento(usuario.id, 'editado', 'usuario', id, mudou.join(', '));
      return { usuario: sessao.publico(db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id)) };
    }
  }
};
