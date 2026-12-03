# Publicar no Railway

## Como está publicado (27/11/2026)

- Projeto `creator-match`, serviço `painel`, ambiente `production`, ligado ao `main` deste repositório: cada push no `main` publica de novo.
- Endereço: https://painel-production-163a2478.up.railway.app
- Configurado pela API do Railway, nas configurações do serviço (não por arquivo): builder RAILPACK, início `npm start`, healthcheck em `/saude` (120 s), reinício em falha (até 10 vezes), volume `painel-volume` em `/data`.
- Variáveis: `DATA_DIR=/data`, `NODE_ENV=production`, `PORT=8080` (a porta do domínio), `TETO_GASTO_USD=50` e `SEGREDO_SESSAO` sorteado na hora, que não está escrito em lugar nenhum além do Railway.
- Sem `ANTHROPIC_API_KEY`: o painel roda com a classificação por palavras e o convite por molde, sem gasto. Para ligar o Claude, o dono põe a chave nas variáveis do serviço.


Só com o "sobe" do dono (fase 10). Este arquivo não tem nenhum segredo e não pode ter.

## O que o serviço precisa

- **Node 22 ou mais novo.** O `package.json` declara em `engines`.
- **Comando de início:** `npm start`. Ele roda o verificador do painel e, se passar, o servidor.
- **Sem instalação de pacote:** não há dependência; `npm install` não baixa nada.
- **Volume persistente montado em `/data`**, com `DATA_DIR=/data`. Banco, backups e trava moram ali. Sem volume, cada deploy apaga tudo.
- **Healthcheck em `/saude`.**
- **Reinício em caso de falha.**

## Configuração do serviço

A configuração por `railway.json` ou `railway.toml` (Config as Code) deixa de ser lida em 01/12/2026. O substituto é a configuração atual do Railway (Infrastructure as Code, em `.railway/`).

**Confira na documentação oficial do Railway na hora do deploy** o nome do arquivo, o formato e como declarar builder, comando de início, healthcheck, política de reinício e volume. Em 27/11/2026 a sessão que escreveu este arquivo não conseguiu abrir a documentação do Railway, então a sintaxe não está aqui de propósito: não copie de memória. Até ter o arquivo conferido, os mesmos valores podem ser postos nas configurações do serviço, no painel do Railway.

## Variáveis

Obrigatórias em produção:
- `SEGREDO_SESSAO`: uma sequência aleatória longa. Sem ela o servidor não sobe em produção.
- `DATA_DIR=/data`.

Para usar o Claude:
- `ANTHROPIC_API_KEY`.
- `TETO_GASTO_USD` (padrão 50).

As outras estão em `.env.example`, com o padrão na `docs/ESPECIFICACAO.md`, seção 4. Segredo só nas variáveis do serviço, nunca em arquivo, commit, log ou conversa.

## Primeiro admin

Não use `railway run node scripts/usuario.js ...`: o `railway run` roda o comando na máquina de quem digita, com as variáveis do serviço, e o usuário iria para um banco local, não para o volume do servidor.

Enquanto o banco não tem nenhum usuário, o servidor escreve no log de início um **código de instalação** de uso único. Abra o painel: ele mostra a tela "Primeira instalação". Copie o código do log (no Railway: Deployments, View logs), escreva nome, e-mail, senha e assinatura, e o primeiro admin é criado já logado. Depois disso a tela some e a rota recusa tudo. O código muda a cada reinício e é trocado depois de 8 tentativas erradas. Os outros usuários o admin cria pelo painel, em Usuários.

## Depois de subir

1. `GET /saude` responde.
2. O log de início mostra a chave do Claude (OK ou o problema) e o gasto contra o teto.
3. Criar o primeiro admin pela tela de instalação (acima).
4. Dados reais só depois do aval do jurídico do cliente (fase 9). Até lá, só a semente fictícia.

## Backup

Diário, com `VACUUM INTO`, guardando `BACKUPS_MANTER` cópias no volume. O admin baixa uma cópia em `GET /api/backup`: guarde fora do Railway.
