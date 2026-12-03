# Prompt para continuar o Creator Match no Claude Code

**Como usar.** Abra o Claude Code na pasta do repositório `creator-match` (clone de `github.com/benjaminkernbaum-ux/creator-match`, privado) e escreva: "leia docs/PROMPT-CLAUDE-CODE.md e continue de onde parou". Este arquivo resume tudo o que foi decidido e construído na conversa de 26 e 27/11/2026. Não tem senha, chave nem contato de ninguém.

---

## 1. De onde o projeto veio

Duas fontes foram fundidas:

1. **O painel de prospecção do dono** (`prospeccao-kol`), em produção desde setembro de 2026, que um Business Development Manager usa para prospectar criadores de conteúdo como parceiros. A arquitetura dele foi descrita num prompt (`PROMPT-NOVO-PROJETO.md`) e o código foi lido, só para leitura, em `C:\Users\benja\OneDrive\Documentos\BDM na corretora BITGET\prospeccao-kol`. Nada dessa pasta pode ser alterado. O código dela não vem para este repositório.
2. **O Concept Brief do Creator Match**, da residência OneMBA (AI for Innovation and Sustainability, Católica Porto, 18/11/2026), em `docs/brief/creator-match-concept-brief.md`.

O Creator Match é o painel de prospecção do avesso: em vez de achar canais na internet e escrever para eles, ele lê uma base de cerca de 250 mil microinfluenciadores que já aceitaram participar (opt-in), classifica cada um por nicho com prova e, para cada campanha de marca, monta a lista, explica cada nome e prepara os convites. A unidade de trabalho deixou de ser o alvo e passou a ser a campanha.

**O cliente do brief:** empresa de marketing de influência no Brasil, cerca de 100 funcionários. O vendedor leva uma semana e meia para achar 30 nomes à mão; perdem cerca de 2 contratos por mês, de R$ 5 a 10 mil cada. O cliente corrigiu na entrevista: qualidade da primeira lista vale mais que velocidade.

**Caso de teste do brief** (é teste automático no repositório): uma marca pede 30 criadores de "moda sustentável" de 1 mil a 25 mil seguidores; só 18 servem; 5 dos mais bem pontuados agora postam sobre games; só 10 aceitam.

## 2. Leia primeiro, nesta ordem

1. `AGENTS.md`: as 15 regras que não mudam, LGPD e como escrever. `CLAUDE.md` importa esse arquivo.
2. `docs/ESPECIFICACAO.md`: produto, dados, pipelines, camada do Claude, travas, telas, segurança, testes, fases, custo.
3. `docs/DECISOES.md`: o que está pendente, assumido e tomado.
4. `docs/brief/`: o problema original, em inglês.

Regras que mais pesam no dia a dia:
- Tudo em português do Brasil: código, comentários, painel, mensagens, documentos.
- Nunca travessão, meia-risca nem hífen solto entre espaços, em nenhum texto nem comentário. Em código que precisa detectar esses caracteres, use os escapes `\u2014` e `\u2013`. Atenção: a ferramenta de escrita de arquivos já converteu esses escapes em caractere literal duas vezes; depois de escrever, confira com `grep -rnP "[\x{2014}\x{2013}]" --include=*.js .` e troque por escape com `sed`.
- O sistema não envia nada na v1: monta, passa pelas travas e abre o aplicativo do vendedor.
- Nenhum teste chama o modelo de verdade nem a internet. Gasto real, deploy, envio, exclusão e publicação só com ok explícito do dono.
- Segredo só em variável de ambiente.
- Comentário explica o porquê e nunca promete o que o código não faz.

## 3. Decisões

**Pendentes** (o dono não respondeu; segui as recomendações e registrei como assumidas):
1. Objetivo: assumido A, demo com dados fictícios agora e piloto real depois.
2. Convites: assumido A, o vendedor aperta Enviar na v1 e o agente faz o resto (prepara, acompanha, lembra e repõe pedindo aprovação). Envio automático só por canal oficial, com lote aprovado e confirmação de entrega, depois que a LGPD estiver resolvida.
3. Conteúdo dos perfis: não se sabe se a base do cliente traz posts e legendas. Ler o Instagram pelo servidor em escala é bloqueado e fere os termos da plataforma. Até decidir, a importação de posts (CSV/XLSX) é o coletor, e a semente fictícia faz o papel da base.
4. Faixa de seguidores: o "25" da entrevista; assumido 1 mil a 25 mil, ajustável por campanha.
5. Data da apresentação na residência: desconhecida.

**Assumidas:** login por pessoa com papel (vendedor, gestor, admin), escalonamento para gestor; painel em português; classificação pelo Haiku 5.5 em lote, só texto; tudo em SQL, nunca a tabela inteira em memória; teto de US$ 50 com custo por campanha à vista; convite com um lembrete no meio do prazo (padrão 4 dias) e a vaga volta para reposição; canais WhatsApp, e-mail, Direct; assinatura do vendedor logado; Railway com a configuração atual (Infrastructure as Code); zero dependência de npm (fetch nativo no lugar do SDK, para o simulador e a trava total valerem do mesmo jeito).

`docs/DECISOES.md` já tem as assumidas acima, marcadas como "assumidas por falta de resposta em 26/11/2026".

## 4. Estado atual (03/12/2026)

Repositório: `github.com/benjaminkernbaum-ux/creator-match`, privado, branch `main`, um commit por etapa. **94 testes passando** (`npm test`).

No ar no Railway desde 27/11/2026: https://painel-production-163a2478.up.railway.app (projeto `creator-match`, serviço `painel`; cada push no `main` publica de novo; detalhes em `docs/DEPLOY.md`). O primeiro admin é criado pela tela de primeira instalação, com o código de uso único do log. Sem `ANTHROPIC_API_KEY` no serviço: roda sem custo, por palavras e molde.

| Fase | Situação |
|---|---|
| 0 Plano | feito (`docs/`) |
| 1 Esqueleto multiusuário | feito |
| 2 Base e semente fictícia | feito |
| 3 Camada do Claude, teto, lote, trava | feito |
| 4 Classificação com prova | feito |
| 5 Briefing e match (caso do brief passa) | feito |
| 6 Validação com histórico | feito |
| 7 Convites, travas e reposição | feito |
| 8 Painel de impacto | feito (API) |
| Painel completo no navegador | feito em 27/11/2026, conferido no navegador e no celular com o caso do brief |
| Documentação final | feita em 27/11/2026 (COMO-USAR, DEPLOY, DECISOES, README, .env.example); falta só copiar o prompt de origem para `docs/origem/` |
| 9 Piloto real | só com aval do jurídico do cliente e do dono |
| 10 Publicação | feita em 27/11/2026, com o "sobe" do dono |
| Auditoria | 27/11/2026: 6 furos corrigidos (aspas nas travas, convite de nome descartado, dono do convite, busca com aspas, último admin, importação com não contatar), com `test/auditoria.test.js` |
| Conferência com o brief | 27/11/2026: data da classificação na lista, Pausar convites, Preparar convites na lista, Salvar rascunho; diferenças que ficam estão em `docs/DECISOES.md` |
| Match | 27/11/2026: aba Match com porcentagem de compatibilidade, faixas 90/80/70/60, juntar perfis à lista (`lib/compatibilidade.js`, `match.juntar`), match na ficha do criador |

### Mapa do código

```
servidor.js        http nativo; carrega rotas/*.js sozinho; ordem: estático, /saude, 404, 401, 403 por papel, 423 se rota.trava e trava ativa, JSON obrigatório em escrita (415), rota, 200
verificar-ui.js    node --check em cada public/*.js e recusa script inline (a CSP bloqueia)
lib/db.js          esquema completo, migração a cada boot, estado, eventos com usuário, transacao, atualizar com lista branca, FTS5 busca_texto
lib/datas.js       datas de negócio em America/Sao_Paulo
lib/http.js        erro, json, lerCorpo, cabeçalhos (CSP fechada, HSTS, no-store), ipDe (último do x-forwarded-for), ehCelular
lib/sessao.js      scrypt, cookie cm_sessao assinado com SEGREDO_SESSAO e marca da senha, freio 8 erros/15 min por IP, papéis
lib/backup.js      VACUUM INTO, guarda 3 cópias; GET /api/backup (admin)
lib/rotina.js      passos: backup, lotes, cadencia, reposicao; última execução no banco
lib/rodada.js      molde de rodada em segundo plano com progresso; reparar() no boot
lib/taxonomia.js   24 nichos, versão 1, sem dados sensíveis, palavras e vizinhos
lib/prefiltro.js   palavras da taxonomia (expressão vale 2), classificação grátis até 70, assuntoRecente
lib/criadores.js   importação CSV/XLSX (@ como chave, não duplica, não apaga, não contatar nunca desliga), posts (12 últimos), saúde, idioma, busca paginada, ficha, exportação
lib/xlsx.js        escritor (veio da origem); lib/xlsx-ler.js leitor próprio; lib/csv.js; lib/telefone.js; lib/idioma.js
lib/semente.js     2 mil criadores fictícios (@..._ficNNNN, e-mail @exemplo.test) com as coortes do brief; CAMPANHA_EXEMPLO (Verde Trama)
lib/orcamento.js   porta única: pior caso, reserva, preços por faixa e cache, lote com reserva gravada, gastos_ia por chamada, verificarChave
lib/trava.js       trava total gravada, instalarBloqueio no fetch global, destrava aumentando TETO_GASTO_USD
lib/claude.js      montarParams (system em cache, output_config.format e effort), lerJson, pedirJSON, modelos por tarefa
lib/classificador.js  material marcado como texto de terceiro, sem contato; prova conferida; rótulo humano intocável; lote, conferirLotes, estimar, porPalavras
lib/briefing.js    validarCriterios; criteriosDoTexto (modelo ou palavras), sempre sugestão
lib/campanhas.js   CRUD, dono, contagens, próximo passo, criarExemplo
lib/match.js       filtros SQL, nota com componentes, frescor, porquê com citação conferida, afrouxamentos, rodar, lista
lib/validacao.js   aprovar, corrigir (vira rótulo humano), escalar, descartar, vagasAbertas
lib/travas.js      regras globais e do convite, partes de 950 para o Direct, limpar, FRASE_SAIDA
lib/convites.js    redigir (Opus) e revisar, molde sem modelo, compor, ver, salvar, abrir (links por canal e aparelho; semente nunca abre), enviei, resposta, lembrete, cadencia
lib/reposicao.js   agente: propõe nomes para vagas abertas, uma vez por dia, nunca convida
lib/impacto.js     contratos, custo por mês e campanha, custo por perfil, listas sem correção, convites, justiça por faixa, energia com fator
scripts/usuario.js cria usuário pelo terminal (senha sem eco); scripts/semente.js popula a demo
test/ajuda.js      banco temporário por arquivo, rede bloqueada; test/simulador.js imita a API (Messages, Batches, models) com modos ruins de propósito
```

### Rotas da API

Sessão: `POST /api/login`, `POST /api/sair`, `GET /api/eu`. Usuários: `GET/POST/PATCH /api/usuarios`. Sistema: `GET /saude`, `GET /api/painel`, `GET /api/orcamento`, `GET /api/backup`, `GET /api/impacto?mes=AAAA-MM`, `GET /api/rodada?chave=`. Base: `GET /api/criadores`, `GET /api/criador?id=`, `POST /api/criadores/importar` ({formato csv|xlsx, conteudo, tipo criadores|posts}), `GET /api/criadores/exportar`, `POST /api/criador/nao-contatar`, `POST /api/criadores/semente`. Classificação: `GET /api/classificacao`, `POST /api/classificacao/lote`, `POST /api/classificacao/conferir`, `POST /api/classificacao/palavras`, `POST /api/criador/classificar`, `POST /api/criador/rotulo`. Campanhas: `GET /api/taxonomia`, `GET/POST /api/campanhas`, `GET/PATCH /api/campanha?id=`, `POST /api/campanha/criterios-do-texto`, `POST /api/campanha/buscar` ({id, afrouxamento, limite}), `GET /api/campanha/lista?id=`, `POST /api/lista/decidir`, `GET /api/escalados`, `GET /api/campanha/historico?id=`, `POST /api/campanha/mais-nomes`, `POST /api/campanha/exemplo`. Convites: `POST /api/campanha/preparar-convites`, `GET /api/campanha/convites?id=`, `GET /api/convite?id=`, `POST /api/convite/salvar`, `POST /api/convite/refazer`, `POST /api/convite/abrir`, `POST /api/convite/enviei`, `POST /api/convite/resposta` (aceitou, recusou, sem_resposta, sair), `POST /api/convite/lembrete`, `POST /api/convite/lembrei`. Chaves de rodada: `busca:<id>` e `convites:<id>`.

### Variáveis de ambiente

`PORT` (4700), `DATA_DIR`, `SEGREDO_SESSAO` (obrigatória em produção), `SESSAO_DIAS`, `ANTHROPIC_API_KEY`, `TETO_GASTO_USD` (50), `MODELO_CLASSIFICACAO` (claude-haiku-5-5), `MODELO_PORQUE` (claude-sonnet-5-5), `MODELO_CONVITE` (claude-opus-5-5), `CLASSIFICAR_LOTE_MAX` (5000), `FATOR_ENERGIA_WH_POR_MTOK` e `FONTE_FATOR_ENERGIA`, `ROTINA_H` (24), `BACKUPS_MANTER` (3), `ESPERA_RETRY_MS` (1500).

### Fatos conferidos em 26/11/2026 (reconfira antes de depender deles)

- Preços por milhão de tokens: Haiku 5.5 US$ 0,10 entrada e 0,50 saída até 100 mil tokens de pedido, 0,50 e 2,50 acima (o pedido inteiro muda de faixa); leitura de cache 0,01, escrita 0,125; lote pela metade. Sonnet 5.5: 2 e 10 (leitura de cache 0,10). Opus 5.5: 4 e 20.
- Saída estruturada é recurso estável: `output_config.format = { type: "json_schema", schema }`, sem cabeçalho beta; `output_config.effort` também existe.
- Railway: `railway.json` e `railway.toml` (Config as Code) deixam de ser lidos em 01/12/2026; o substituto é Infrastructure as Code (`.railway/railway.ts`); builders válidos são RAILPACK e DOCKERFILE.
- O `node:sqlite` do Node 22 tem FTS5 com `remove_diacritics`.

### Custo estimado

Classificar 250 mil perfis só com texto no Haiku 5.5 em lote: US$ 40 a 65 (cerca de 1.500 tokens de entrada e 300 de saída por perfil). Com 3 imagens por perfil, perto do dobro; no Sonnet, umas 20 vezes mais. Uma campanha (porquê de 100 finalistas e 30 convites): poucos dólares. Medir numa amostra de 200 antes de qualquer rodada grande.

## 5. O que fazer agora, em ordem

As seções 5.1 e 5.2 abaixo estão feitas; ficam como registro. Pendências abertas com o dono: interface em inglês ou seletor de idioma (o brief pede inglês), copiar o prompt de origem para `docs/origem/`, fase 9 (piloto real) e a migração do `railway.json` do painel de origem.

### 5.1 Painel completo no navegador (`public/app.js`)

Sem framework, sem nada de fora e sem script inline: cliques por delegação com `data-acao`, formulários com `data-form`. Escape todo texto do banco (função `esc` já existe). Rotas por hash. `public/index.html` e `public/estilo.css` já estão prontos (fundo claro, azul escuro, barra fixa embaixo no celular, classes `cartao`, `item`, `porque`, `comp`, `barra`, `chip`, `aviso`, `bloqueio`, `janela`). Telas:

1. **Campanhas** (`#/campanhas`): lista com o próximo passo de cada uma (`proximo.texto`), botão Nova campanha e Campanha de exemplo; para gestor, bloco "Escalados para você".
2. **Campanha** (`#/campanha/<id>`), em abas:
   - Briefing: marca, título, texto do briefing com "Sugerir critérios" (mostra a sugestão e a observação para conferir antes de gravar), critérios (nichos da `/api/taxonomia`, faixa, quantidade, UFs, cidades, marcas de referência, concorrentes, prazo), bloco fixo com aviso para conferir cada valor, Salvar, Buscar nomes.
   - Lista: barra de progresso da rodada (consulta `/api/rodada?chave=busca:<id>`), resumo "N de M servem", afrouxamentos com quantos nomes cada um traz e botão de aplicar, cada nome com nichos, seguidores, nota e componentes, porquê com os posts citados, frescor e motivo, e os botões Aprovar, Corrigir (campo, nicho correto, motivo), Escalar (gestor, motivo), Descartar; histórico de decisões; Pedir mais nomes.
   - Convites: Preparar convites (com progresso), lista com status, um convite por vez com texto editável, bloqueios em vermelho, avisos em amarelo, canal, "Copiar e abrir" (copia o texto para a área de transferência e abre o link; no Direct, um botão "Copiar parte N" por parte; criador fictício mostra o aviso e não abre nada), "Enviei, próximo", respostas (aceitou, recusou, sem resposta, pediu para sair), lembrete quando `lembrar` for verdadeiro, progresso contra a meta, Repor vagas.
   - Valor: lançar o valor do contrato fechado.
3. **Base** (`#/base`): busca, filtros (nicho, faixa, UF, saúde, classificação), paginação, ficha do criador (dados, nichos com prova, posts, histórico, campanhas, "não é deste nicho", "não contatar"), importação de CSV ou XLSX (lê o arquivo no navegador; XLSX vai em base64), situação da classificação com estimativa de custo, Classificar por palavras e Classificar em lote (com confirmação mostrando o custo estimado quando a API responder 409), Semente fictícia (admin).
4. **Impacto** (`#/impacto`): filtro por mês e os blocos de `/api/impacto`, com "estimativa" escrito onde for estimativa.
5. **Usuários** (`#/usuarios`, admin): criar, papel, ativar e desativar; cada pessoa edita a própria assinatura (sem assinatura, o convite é barrado).
6. Topo: faixa vermelha quando `/api/orcamento` disser trava ativa, com gasto e como destravar; gasto contra o teto.

Pronto quando: o verificador passa, e dá para fazer o caso do brief inteiro pelo navegador com a semente (criar a campanha de exemplo, buscar, ver 18 de 30 e os 5 barrados, aprovar, preparar, abrir, registrar envio e resposta, ver o impacto), também no celular. Teste a navegação de verdade subindo o servidor localmente.

### 5.2 Documentação e conferência

- Copiar o prompt de origem para `docs/origem/PROMPT-NOVO-PROJETO.md` (o dono pediu "tudo no GitHub"). Ele está na conversa e na pasta do painel de origem; não tem segredo.
- Atualizar `docs/DECISOES.md` (seção 3 acima), `README.md` (estado: fases 1 a 8 prontas) e `docs/ESPECIFICACAO.md` (a dependência ficou zero; o painel de impacto usa a tabela `gastos_ia`).
- Escrever `COMO-USAR.md` (o dia a dia em poucos botões, o que roda sozinho, regras dos convites, teto, variáveis) e `docs/DEPLOY.md` sem nenhum segredo (volume em `/data`, healthcheck `/saude`, IaC do Railway conferida na documentação, criar o primeiro admin com `railway run node scripts/usuario.js criar ...`).
- `.env.example` com as variáveis e valores vazios.
- Rodar todos os testes, o verificador, subir local e fazer o fluxo de ponta a ponta. Commit por etapa, push.

### 5.3 Depois, só com o dono

- Fase 9, piloto real: amostra da base do cliente, só com aval do jurídico para as perguntas de LGPD (opt-in cobre leitura por IA, envio para a API fora do Brasil, contato automático; retenção; saída; transparência de IA). Medir custo na amostra de 200 antes.
- Fase 10, publicação no Railway: só com o "sobe". Depois, `/saude` respondendo e o log mostrando chave e gasto.

## 6. Pendências fora do código

- **Urgente no painel de origem, em produção:** o `railway.json` dele usa Config as Code com builder NIXPACKS. A partir de 01/12/2026 o arquivo deixa de ser lido, e healthcheck, reinício e comando de início passam a depender das configurações do serviço. Não mexa sem autorização; ofereça migrar à parte.
- **Acesso da namorada do dono:** ela vai usar o repositório no ChatGPT dela. O repositório é privado, então a conta GitHub dela precisa ser convidada como colaboradora. Falta o usuário dela; convidar manda e-mail, então só com o ok do dono.
- O repositório foi criado pelo navegador onde o dono está logado no GitHub; a sessão de nuvem não consegue criar repositório, só usar um existente.

## 7. Como trabalhar com o dono

- Ele usa muito o celular: respostas curtas, primeiro o resultado.
- Pergunte só o que bloqueia; no resto, siga a especificação e diga o que assumiu.
- Uma fase por commit, com testes passando, mensagem de commit em português explicando o porquê, e push.
- Relate o resultado como ele é, inclusive teste que falhou.
- Nunca escreva senha, chave ou token em arquivo, commit, log ou conversa; login é com ele.
