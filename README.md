# Creator Match

Para cada campanha de marca, o Creator Match entrega ao vendedor uma lista qualificada de microinfluenciadores da base, com o porquê de cada nome, e deixa os convites prontos. A base tem cerca de 250 mil criadores que já aceitaram participar (opt-in) e hoje não tem nenhuma classificação por nicho.

O projeto nasceu do Concept Brief da residência OneMBA (AI for Innovation and Sustainability, Católica Porto, 18/11/2026) e é construído sobre a arquitetura de um painel de prospecção que roda em produção desde setembro de 2026.

## Estado (27/11/2026)

Fases 1 a 8 prontas, com o painel completo no navegador: dá para fazer o caso do brief inteiro com a semente fictícia (campanha de exemplo, 18 de 30 servem, 5 barrados por mudarem de assunto, aprovação, convites, respostas, impacto), também no celular. 94 testes passando (`npm test`).

Publicado no Railway em 27/11/2026: https://painel-production-163a2478.up.railway.app (detalhes em `docs/DEPLOY.md`).

Falta, e só com o dono:
- Fase 9, piloto real: só com o aval do jurídico do cliente para as perguntas de LGPD (`docs/ESPECIFICACAO.md`, seção 10).
- Copiar o prompt de origem para `docs/origem/PROMPT-NOVO-PROJETO.md`: ele está na pasta do painel de origem, na máquina do dono, fora do alcance da sessão de nuvem.

As decisões que o dono não respondeu foram assumidas pela recomendação e estão em `docs/DECISOES.md`.

## Por onde começar

| Quem | Leia |
|---|---|
| Qualquer IA (Claude, ChatGPT, Codex, Gemini) | `AGENTS.md`, depois `docs/ESPECIFICACAO.md` e `docs/DECISOES.md` |
| Quem quer entender o problema | `docs/brief/creator-match-concept-brief.md` |
| Quem vai usar | `COMO-USAR.md` |
| Quem vai publicar | `docs/DEPLOY.md` |
| Quem vai construir | `docs/ESPECIFICACAO.md`, seção 12 (fases) |

## Estrutura

```
AGENTS.md            regras para qualquer IA ou pessoa que trabalhar aqui
CLAUDE.md            as mesmas regras, para o Claude Code
COMO-USAR.md         o dia a dia em poucos botões
servidor.js          http nativo; carrega as rotas de rotas/
lib/                 banco, sessão, Claude (porta única e trava), classificação, match, convites, impacto
rotas/               a API, por área
public/              o painel: index.html, app.js, estilo.css (sem framework)
scripts/             criar usuário e popular a semente fictícia
test/                testes com o simulador do Claude, sem internet
verificar-ui.js      confere a sintaxe do painel antes de subir
docs/
  ESPECIFICACAO.md   o que o sistema faz, como, e em que ordem construir
  DECISOES.md        decisões pendentes, assumidas e tomadas, com data
  DEPLOY.md          como publicar no Railway, sem segredo
  PROMPT-CLAUDE-CODE.md  para continuar no Claude Code de onde parou
  brief/             o Concept Brief original da residência (em inglês)
```

## Rodar

```
node scripts/usuario.js criar --nome "Seu Nome" --email voce@empresa.com --papel admin
npm run semente
npm start            # http://localhost:4700
npm test
```

Node 22 ou mais novo. Sem `npm install`: não há dependência.

## Usar com outra IA

O repositório é privado. Para uma IA ler, a conta do GitHub de quem usa precisa ter acesso (dona ou colaboradora) e o GitHub precisa estar conectado nessa IA. No ChatGPT, isso é feito pelo conector do GitHub, escolhendo este repositório.

Peça à IA para começar por `AGENTS.md`: é lá que estão as regras que não mudam.
