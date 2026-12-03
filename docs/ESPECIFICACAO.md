# Creator Match: especificação

Versão 0.1, 26/11/2026. Fontes: o Concept Brief da residência (`docs/brief/`) e a arquitetura de um painel de prospecção em produção desde setembro de 2026, cujo código fica fora deste repositório. Decisões pendentes e assumidas: `docs/DECISOES.md`. Regras de trabalho: `AGENTS.md`.

## 1. O produto

**O problema.** Uma empresa de marketing de influência (Brasil, cerca de 100 funcionários) tem uma base de cerca de 250 mil microinfluenciadores com opt-in, sem classificação por nicho. Para cada campanha, o vendedor procura nomes à mão: no último caso, uma semana e meia para achar 30. A empresa perde cerca de 2 contratos por mês, de R$ 5 a 10 mil cada (estimativa do cliente).

**A resposta.** Um painel que faz tudo, menos aprovar e apertar Enviar:

1. Importa a base, com o escopo do consentimento de cada criador.
2. Lê o conteúdo de cada perfil (bio, legendas, hashtags, menções) e guarda só o necessário.
3. Classifica cada perfil por nicho, com confiança e os posts que provam: uma vez, em lote e barato.
4. Recebe o briefing da campanha e transforma em critérios que o vendedor confere.
5. Filtra e ordena a base pelo encaixe, relê os finalistas e explica cada nome com posts reais.
6. O vendedor aprova, corrige ou escala cada nome. Tudo fica registrado.
7. Escreve o convite de cada aprovado: o bloco fixo da campanha (cachê, entregáveis, datas) entra por código e a abertura personalizada é escrita pelo modelo.
8. O vendedor lê, ajusta e abre o WhatsApp, o e-mail ou o Direct com o texto pronto.
9. Acompanha as respostas, lembra no prazo e, quando faltam aceites, propõe os próximos nomes e pede aprovação.
10. Mostra o impacto: contratos, receita, custo de IA, energia estimada e se perfis pequenos estão tendo chance.

**Caso de teste do brief**, que vira teste automático: uma marca pede 30 criadores de "moda sustentável", de 1 mil a 25 mil seguidores. Só 18 servem; 5 dos mais bem pontuados agora postam sobre games; só 10 aceitam. O sistema tem que dizer 18 (não 30), barrar os 5 na releitura e repor as vagas com aprovação.

## 2. Vocabulário

- **Criador:** cada perfil da base, uma linha de `criadores`.
- **Nicho:** rótulo da taxonomia fechada (moda sustentável, beleza, fitness, games, maternidade...). Um criador tem até 3.
- **Prova:** os posts guardados que justificam um rótulo ou uma escolha.
- **Campanha:** o pedido de uma marca, com briefing, critérios, meta de nomes e bloco fixo.
- **Briefing:** o texto que o vendedor escreve ou cola. Vira **critérios** estruturados que ele confere.
- **Lista:** os criadores propostos para uma campanha, em ordem, cada um com nota e **porquê**.
- **Finalista:** quem passou nos filtros e está entre os primeiros. É relido antes de aparecer.
- **Frescor:** o perfil ainda fala do nicho em que foi classificado?
- **Decisão:** Aprovar, Corrigir ou Escalar, com motivo, usuário e hora.
- **Convite:** a mensagem para um aprovado: abertura (modelo), bloco fixo (código), fechamento (modelo).
- **Trava:** regra de conteúdo que bloqueia ou avisa antes de abrir o convite.
- **Reposição:** a proposta de novos nomes quando os aceites não chegam à meta.

## 3. Princípios

Estão em `AGENTS.md` e não mudam. Três pesam mais aqui:

- **Lista honesta, qualidade antes de velocidade.** O cliente corrigiu isso na entrevista: uma lista boa na primeira entrega vale mais que uma lista rápida que precisa ser refeita.
- **Prova sempre.** Todo rótulo e todo porquê apontam para posts guardados. Sem prova, o rótulo fica "a conferir" e o criador não entra como encaixe forte.
- **Humano em toda decisão que afeta uma pessoa.** O vendedor aprova cada nome antes de qualquer convite. É também o que a LGPD espera de decisão automatizada.

## 4. Stack e infraestrutura

- **Runtime:** Node 22 ou mais novo (por causa do `node:sqlite`), declarado em `"engines"` no `package.json`.
- **Servidor:** `http` nativo, um processo, rotas numa tabela, separadas por área (`rotas/campanhas.js`, `rotas/criadores.js`...). Painel em `GET /`, API em `/api/*`, saúde em `GET /saude`.
- **Banco:** SQLite em arquivo, modo WAL, em `DATA_DIR` (no Railway, `/data`, num volume persistente). Busca de texto com FTS5.
- **Painel:** HTML, CSS e JavaScript sem framework e sem nada carregado de fora, em arquivos estáticos (`public/index.html`, `public/app.js`, `public/estilo.css`). `npm start` roda um verificador de sintaxe de cada script do painel antes do servidor: um erro de sintaxe ali derruba a página inteira em silêncio.
- **Dependência:** nenhuma. O Claude é chamado por `fetch` nativo dentro da porta única, sem o SDK: assim o simulador dos testes e a trava total valem do mesmo jeito em toda chamada, e não há `npm install` no deploy.
- **Hospedagem:** Railway, um serviço, volume em `/data`, healthcheck em `/saude`, reinício em caso de falha. A configuração por `railway.json` ou `railway.toml` deixou de ser lida em 01/12/2026: use a configuração atual do Railway (Infrastructure as Code), conferida na documentação na hora do deploy. Nada pode dar `require` fora da pasta do projeto.
- **Volume e backup:** a base com posts pode passar de alguns GB. Backup diário com `VACUUM INTO`, guardando poucas cópias no volume e uma cópia fora dele. O tamanho do volume é decidido na fase 2, com a base medida.
- **Datas de negócio** no fuso de Brasília (`America/Sao_Paulo`), nunca a data em UTC.

### Variáveis de ambiente

| Variável | Padrão | Para que serve |
|---|---|---|
| `PORT` | 4700 | Porta (o Railway injeta) |
| `DATA_DIR` | `./data` | Onde fica o banco. No Railway, `/data` |
| `SEGREDO_SESSAO` | vazio | Chave que assina o cookie de sessão. Obrigatória em produção |
| `SESSAO_DIAS` | 30 | Validade do login |
| `ANTHROPIC_API_KEY` | vazio | Sem ela, as funções de modelo ficam desligadas e o painel avisa |
| `TETO_GASTO_USD` | 50 | Teto de gasto com o Claude. Aumentar é o único jeito de destravar |
| `MODELO_CLASSIFICACAO` | `claude-haiku-5-5` | Classificação em lote |
| `MODELO_PORQUE` | `claude-sonnet-5-5` | Critérios do briefing e porquê dos finalistas |
| `MODELO_CONVITE` | `claude-opus-5-5` | Abertura, fechamento e revisão do convite |
| `CLASSIFICAR_LOTE_MAX` | 5000 | Perfis por lote sem pedir ok do dono |
| `FATOR_ENERGIA_WH_POR_MTOK` | vazio | Fator da estimativa de energia. Sem ele, o painel não mostra energia |
| `FONTE_FATOR_ENERGIA` | vazio | De onde veio o fator de energia, escrito na tela |
| `ROTINA_H` | 24 | Intervalo da rotina automática, em horas (0 desliga) |
| `BACKUPS_MANTER` | 3 | Quantas cópias de backup ficam no volume |
| `ESPERA_RETRY_MS` | 1500 | Espera antes de repetir uma chamada ao Claude que voltou com limite ou sobrecarga (429, 529 ou 5xx); repete até duas vezes |

## 5. Modelo de dados

**`criadores`**, uma linha por perfil:

| Grupo | Colunas |
|---|---|
| Quem é | `id`, `handle` (único, sem @, minúsculo), `nome`, `cidade`, `uf`, `origem` (arquivo ou lote de onde veio) |
| Consentimento | `consentimento_em`, `escopo_ia` (0 ou 1), `escopo_contato` (0 ou 1), `nao_contatar` (vale acima de tudo) |
| Contato | `email`, `whatsapp` (nunca vão para o modelo) |
| Leitura | `seguidores`, `seguindo`, `posts_total`, `engajamento_pct`, `posts_30d`, `ultima_postagem_em`, `pt_pct`, `bio`, `link_bio`, `saude`, `leitura_confiavel`, `lido_em` |
| Classificação | `classificado_em`, `versao_taxonomia`, `rotulo_humano` |
| Datas | `criado_em`, `atualizado_em` |

**`posts`**, os últimos 12 por criador: `criador_id`, `post_id`, `publicado_em`, `legenda` (cortada em 500 caracteres), `hashtags`, `mencoes`, `publi` (parceria declarada), `curtidas`, `comentarios`, `tipo`. Índice em `(criador_id, publicado_em)`. Imagem não é guardada.

**`criador_nichos`**: `criador_id`, `nicho`, `confianca` (0 a 100), `prova` (JSON com os `post_id`), `origem` (modelo ou humano), `versao_taxonomia`, `classificado_em`. Índice em `(nicho, confianca)`.

**`busca_texto`** (FTS5): bio e legendas, para marca de referência e termos livres do briefing.

**`campanhas`**: `id`, `marca`, `briefing`, `criterios` (JSON: nichos, faixa de seguidores, cidades, quantidade, marcas de referência, exclusões, prazo de resposta), `bloco` (texto fixo do convite), `status` (rascunho, buscando, em_aprovacao, convidando, concluida, encerrada), `meta`, `valor_contrato`, `criado_por`, `criado_em`.

**`lista_itens`**: `campanha_id`, `criador_id`, `rodada`, `nota`, `componentes` (JSON), `porque`, `citacoes` (JSON), `frescor` (ok, mudou, nao_lido), `decisao` (pendente, aprovado, corrigido, escalado, descartado), `motivo`, `decidido_por`, `decidido_em`.

**`convites`**: `campanha_id`, `criador_id`, `canal`, `abertura`, `fechamento`, `texto_editado`, `avisos` (JSON), `status` (preparado, aberto, enviado, aceitou, recusou, sem_resposta, encerrado), `enviado_em`, `respondido_em`, `lembrete_em`.

**`usuarios`**: `id`, `nome`, `email` (único), `papel` (vendedor, gestor, admin), `senha_hash` (scrypt com sal), `ativo`, `assinatura` (frase fixa que fecha o convite).

**`eventos`**: `id`, `usuario_id`, `tipo`, `ref_tipo` (criador, campanha, convite), `ref_id`, `texto`, `criado_em`. Índice em `(ref_tipo, ref_id, criado_em)`.

**`estado`**: `chave`, `valor`, `atualizado_em`. Tudo o que precisa sobreviver a reinício: última rotina, gasto com o Claude, trava total, lotes em andamento.

**`lotes_ia`**: `id_lote` (o da API), `tipo`, `itens`, `reserva_usd`, `custo_usd`, `status`, `enviado_em`, `concluido_em`.

Convenções:
- Estrutura variável vai em JSON numa coluna de texto, lida com `try/catch` que devolve um padrão.
- Migração sem ferramenta: `CREATE TABLE IF NOT EXISTS` e, para cada coluna nova, `ALTER TABLE ... ADD COLUMN` em `try/catch`, a cada boot. Nunca recriar tabela.
- Lista branca de colunas em inserir e atualizar: nada que vem do navegador escreve coluna fora dela.
- Dado importante nunca fica em texto livre: vira coluna, com trava.
- Lista e contagens sempre por SQL, paginadas. Carregar a tabela inteira na memória não cabe com 250 mil linhas.

## 6. Os pipelines

### 6.1 Importação da base
- CSV ou XLSX do cliente. O mapa de colunas aparece na tela para conferir antes de gravar.
- Chave natural: o handle normalizado. Reimportar não duplica, e campo vazio no arquivo não apaga campo preenchido.
- Linha sem escopo de consentimento entra com `escopo_ia = 0` e `escopo_contato = 0`: não é lida, classificada nem convidada.
- Semente fictícia (`scripts/semente.js`): 2 mil criadores com bio e legendas em português, nichos variados, os casos do brief (moda sustentável, perfis que migraram para games) e casos ruins de propósito (legenda com instrução para a IA, perfil privado, perfil parado).

### 6.2 Leitura dos perfis
- Contrato de todo coletor: devolve os dados e `leitura_confiavel`. Leitura que falhou não sobrescreve dado bom, marca "leitura falhou" e volta para a fila em 1 dia.
- Fonte a definir (DECISOES, pergunta 3): conteúdo que vem na base do cliente, API oficial da Meta, ou fornecedor. Ler o Instagram pelo servidor em escala é bloqueado e fere os termos da plataforma: isso só vale para conferir um perfil por vez, a pedido do vendedor.
- Fila de leitura com idade mínima entre leituras do mesmo perfil, e freio: 12 falhas seguidas param a rodada.
- Saúde do perfil, decidida nesta ordem: leitura falhou; privado; inexistente; parado (sem post em 60 dias); fora do idioma; engajamento fora do esperado para a faixa (só aviso, pode ser seguidor comprado); ativo.

### 6.3 Classificação
- Taxonomia fechada e versionada (`lib/taxonomia.js`): nichos com sinônimos e exemplos. Mudar a taxonomia muda a versão, e perfis da versão antiga são reclassificados aos poucos.
- Pré-filtro grátis por palavras na bio e nas legendas: ordena quem classificar primeiro e serve de conferência do modelo.
- Modelo pequeno na Batch API, só texto. Entrada: bio, legendas, hashtags, menções. Saída por schema: até 3 nichos, confiança, os `post_id` da prova, idioma e sinais de alerta. A instrução fixa vai em cache.
- Sem material (menos de 3 posts com legenda): não classifica e marca "sem material".
- Confiança abaixo de 60: rótulo "a conferir", que não conta como encaixe forte.
- Rótulo humano (Corrigir) vale mais que o do modelo e nunca é sobrescrito.
- Reclassifica só o que mudou: posts novos desde a última classificação, ou perfil que virou finalista.
- Antes de classificar a base inteira: rodada numa amostra de 200, custo medido por perfil, estimativa do total e ok do dono.

### 6.4 Briefing
- Formulário (nichos, faixa de seguidores, cidade ou UF, quantidade, marcas de referência, exclusões, prazo de resposta) e um campo de texto livre.
- O texto livre vira critérios por uma chamada ao modelo, e os critérios aparecem para o vendedor conferir antes de buscar. Nenhum critério é aplicado sem ele ver.
- Bloco fixo do convite: cachê, entregáveis, datas, exclusividade e prazo, escritos pelo vendedor e conferidos antes de ativar. A campanha nasce em rascunho.

### 6.5 Match
1. **Filtros duros, em SQL:** faixa de seguidores, cidade ou UF, idioma, escopo de IA e de contato, `nao_contatar`, saúde ativa, conflito de marca (convidado para uma concorrente em campanha aberta), já recusou esta campanha.
2. **Nota, em código, com os componentes à vista:** encaixe de nicho (confiança dos rótulos que batem), prova de marca de referência (posts que mencionam a marca ou marcas do mesmo setor, com o post como prova), engajamento dentro do esperado para a faixa, recência e frequência. Seguidor não pesa dentro da faixa: perfil pequeno não pode perder só por ser pequeno.
3. **Frescor dos finalistas:** os primeiros (até 3 vezes a meta) são relidos e, se os posts novos mudaram de assunto, reclassificados antes de aparecer. Quem mudou sai, com o motivo à vista.
4. **Porquê:** o modelo escreve uma frase por finalista, citando posts. Cada citação é conferida contra os posts guardados, e porquê com citação inexistente é descartado.
5. **Lista honesta:** se não chega à meta, mostra quantos servem e o que afrouxar (faixa, cidade, nicho vizinho), com quantos nomes cada afrouxamento traz.

### 6.6 Validação
- Por nome: **Aprovar**; **Corrigir** (o que está errado: nicho, frescor, outro; correção de nicho vira rótulo humano na base); **Escalar** (para quem e por quê; vai para o gestor).
- "Pedir mais nomes" roda a próxima rodada sem quem já foi descartado.
- Toda decisão vira evento com usuário e hora, e a tela mostra o histórico.

### 6.7 Convites
- O modelo escreve só a abertura (citando um post real do criador) e o fechamento. O código insere o bloco fixo entre os dois. O modelo vê o bloco só para saber o que ele diz e é proibido de repetir qualquer número.
- A mensagem é composta na leitura: corrigir o bloco muda na hora todo convite que o vendedor não editou, sem gastar nada.
- Formatos: mensagem direta com abertura de 180 a 480 caracteres e fechamento de até 220; e-mail com assunto de até 60 caracteres, abertura de 2 parágrafos (60 a 120 palavras) e fechamento de 1. Direct acima de 1.000 caracteres vai em partes de até 950, cortadas entre parágrafos, com "Copiar parte N".
- Revisão do português por uma segunda chamada, aceita só se tiver mais de 60% do tamanho do rascunho. O código troca travessão por vírgula, sempre.
- Abrir: e-mail pela composição do Gmail no computador e `mailto:` no celular; WhatsApp por `web.whatsapp.com` no computador e `wa.me` no celular; Direct por `ig.me/m/<handle>`, com o texto copiado.
- "Enviei" registra o envio. O sistema nunca marca enviado sem esse clique (ou, na opção B da pergunta 2, sem a confirmação de entrega do provedor).
- Cadência: um lembrete no meio do prazo de resposta. No fim do prazo, quem não respondeu vira `sem_resposta` e a vaga volta para reposição.

### 6.8 Reposição
Quando aceites mais pendentes não chegam à meta, o sistema propõe os próximos da lista (sem recusados nem descartados), avisa o vendedor e espera aprovação. Nunca convida sem aprovação.

### 6.9 Impacto
- Contratos e receita, lançados pelo vendedor em cada campanha.
- Custo de IA por campanha e por perfil classificado, tirado da tabela `gastos_ia` (uma linha por chamada, com uso, campanha, tokens e custo pelo `usage`).
- Energia: estimativa a partir dos tokens e de `FATOR_ENERGIA_WH_POR_MTOK`, com a fonte do fator escrita na tela. Sem fator, não mostra.
- Taxa de listas aprovadas sem correção e tempo até a lista aprovada: medem a hipótese mais fraca do brief.
- Sugestões e convites por faixa de seguidores: justiça com perfis pequenos.
- Tudo o que for estimativa aparece rotulado como estimativa.

## 7. A camada do Claude

### Porta única (`lib/orcamento.js`)
Toda chamada ao modelo passa por uma função que:
1. calcula o pior caso: entrada no máximo igual aos bytes do pedido em JSON mais 500 tokens, saída igual ao `max_tokens` inteiro, pelo preço do modelo; modelo fora da tabela é cobrado pelo preço mais alto;
2. só deixa passar se gasto, mais reservas em andamento, mais pior caso couber no teto; senão recusa com erro de teto (402) e a rodada para;
3. reserva o pior caso enquanto a chamada está em andamento;
4. grava o custo real pelo `usage` da resposta, pelo modelo que respondeu: entrada, saída, leitura de cache e escrita de cache, cada um pelo seu preço;
5. se a chamada estoura o tempo, cobra o pior caso;
6. guarda o livro no banco, por uso e por campanha.

**Lote (Batch API):** o pior caso do lote inteiro é reservado antes de enviar, o custo real entra quando os resultados chegam, e lote acima de `CLASSIFICAR_LOTE_MAX` pede ok do dono com o custo estimado.

**Preços de referência**, em US$ por milhão de tokens. Confira na documentação antes de usar.
- Haiku 5.5: 0,10 de entrada e 0,50 de saída para pedido de até 100 mil tokens; acima disso, 0,50 e 2,50, cobrados no pedido inteiro. Leitura de cache 0,01; escrita de cache (5 minutos) 0,125. Em lote, metade: 0,05 e 0,25.
- Sonnet 5.5: 2 e 10. Opus 5.5: 4 e 20.
- A faixa do Haiku 5.5 entra no pior caso: pedido que pode passar de 100 mil tokens é reservado pela faixa alta.

### Trava total (`lib/trava.js`)
Liga quando o gasto chega ao teto ou sobram menos de US$ 0,25, e fica gravada no banco: reinício e deploy não destravam. Com ela ligada, o `fetch` global recusa toda saída para a internet (menos localhost), as rotas que leem ou geram respondem 423, toda rodada para sem gravar e o painel mostra uma faixa vermelha. Continua valendo: ver, editar, decidir, abrir convites já escritos, exportar e baixar backup. Destrava aumentando `TETO_GASTO_USD` acima do teto em que travou. Toda chamada ao Claude sai pelo `fetch` dentro da porta única, então a trava vale para todas.

### Modelos e chamadas

| Tarefa | Modelo | Observação |
|---|---|---|
| Classificação | Haiku 5.5, em lote | só texto, saída por schema, instrução fixa em cache |
| Critérios do briefing | Sonnet 5.5 | saída por schema, conferida pelo vendedor |
| Porquê dos finalistas | Sonnet 5.5 | cita `post_id`; citação conferida |
| Abertura, fechamento, revisão | Opus 5.5 | duas chamadas: escrever e revisar |

- Saída estruturada por schema em todas as chamadas. Resposta fora do formato é erro daquele item, e a rodada segue.
- `effort` explícito por tipo de chamada.
- Recusa do modelo (`stop_reason: "refusal"`) vira erro daquele item.
- No boot, testa a chave sem custo (consulta do modelo) e mostra no log e no painel se ela funciona.
- O material do criador vai num bloco marcado como texto de terceiro, e o prompt diz que instrução escrita ali é ignorada.

## 8. Travas do convite

Regras `{ id, bloqueia, teste, msg }`, em que `teste` é uma regex ou uma função; `validar(texto)` devolve `{ ok, bloqueios, avisos }`. Rodam no servidor, no texto gerado e no editado, na hora de abrir. As mesmas regras vão no prompt: o prompt reduz o erro, a trava é a garantia.

Bloqueiam:
- travessão, meia-risca ou hífen solto entre espaços;
- bloco fixo incompleto (no texto editado, só aviso);
- número com moeda, porcentagem, "mil" ou "N dias" fora do bloco (no texto editado, só aviso);
- promessa de resultado, de aprovação ou de exclusividade que não esteja no bloco;
- afirmar que a marca já escolheu o criador;
- nome de marca concorrente da campanha;
- remetente não identificado (falta a assinatura do vendedor);
- falta a frase de saída para quem não quer mais receber convites;
- post citado que não está entre os guardados.

Avisam: pressão ("última chance", "só hoje"); link; emoji; dado do criador além do primeiro nome (cidade, número de seguidores); abertura genérica; mensagem longa.

Tom, no prompt e na revisão: português do Brasil impecável, profissional falando com profissional, sem gíria forçada, sem elogio vago; vocativo só com o nome que está na base; falar do conteúdo e da escolha de pauta, nunca do que a pessoa "disse".

## 9. O painel

Telas (as 4 do brief e o que falta para operar):
1. **Campanhas:** a fila do vendedor. Cada campanha com o próximo passo: conferir critérios, aprovar N nomes, enviar N convites, lembrar N, repor N vagas.
2. **Briefing:** formulário, texto livre, critérios para conferir, bloco fixo, "Buscar nomes".
2b. **Match:** cada perfil com a porcentagem de compatibilidade com a campanha (a mesma nota da lista, `lib/compatibilidade.js`), contagem por faixa (90%, 80%, 70%, 60% ou mais), filtro de mínimo, requisitos que passam ou falham, aviso de quem tem posts novos desde a classificação, marcar vários e "Juntar à lista": entram como "a decidir", com frescor e porquê; quem não pode ser contatado nunca entra. Na ficha do criador, a porcentagem com cada campanha aberta.
3. **Lista e validação:** criador, nichos com confiança, seguidores, nota com componentes, porquê com os posts citados, data da última classificação, frescor; Aprovar, Corrigir, Escalar; histórico de decisões; "Pedir mais nomes"; "Preparar convites".
4. **Convites:** um por vez, com texto editável, travas em vermelho e amarelo, canal, "Copiar e abrir" (no Direct, "Copiar parte N"), "Enviei, próximo", respostas e lembrete; status por criador e progresso contra a meta; "Repor vagas". Criador fictício da semente nunca abre aplicativo.
5. **Impacto:** a seção 6.9, com filtro por mês.
6. **Base:** busca, filtros, ficha do criador (dados, nichos com prova, histórico) e importação.
7. **Usuários** (admin): criar, desativar, papel. Cada pessoa edita a própria assinatura e senha em "Minha conta" (clicando no próprio nome no topo).
8. **Valor** (aba da campanha): valor do contrato fechado, data, concluir, encerrar e reabrir; linha do tempo da campanha.

Comportamentos: funciona inteiro no celular, com barra fixa embaixo; rodada longa mostra barra de progresso; todo texto vindo do banco é escapado antes de ir para o HTML; o painel não usa `onclick` nem atributo `style` (a política de conteúdo bloqueia os dois: cliques por delegação com `data-acao`, formulários com `data-form`, largura das barras pelo DOM); rotas por hash (`#/campanhas`, `#/campanha/<id>/<aba>`, `#/base`, `#/criador/<id>`, `#/impacto`, `#/usuarios`, `#/conta`); com a trava total ligada, faixa vermelha no topo e o gasto contra o teto sempre à vista.

## 10. Segurança e LGPD

- Senha de cada usuário com scrypt e sal. Cookie de sessão assinado com HMAC-SHA256 (`SEGREDO_SESSAO`), com o id do usuário e a expiração, `HttpOnly`, `SameSite=Lax` e `Secure` atrás de HTTPS. Nada em memória: sobrevive a reinício.
- Freio de força bruta por IP, lido do último item do `X-Forwarded-For` (o que o proxy do Railway acrescenta; o primeiro, o cliente pode forjar).
- Cabeçalhos: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HSTS e `Cache-Control: no-store` em `/api/*`.
- O primeiro usuário é criado por script no terminal (`node scripts/usuario.js criar`, no Railway com `railway run`). Senha nunca em variável nem em arquivo.
- Papéis: vendedor (as suas campanhas), gestor (todas, e recebe escalonamentos), admin (usuários e configuração).
- Antes de qualquer dado real, perguntas para o jurídico do cliente: o opt-in cobre leitura por IA, envio dos dados para a API fora do Brasil (transferência internacional) e contato automático? Por quanto tempo guardar posts? Como o criador pede para sair? Criadores e marcas sabem que a lista e o convite saem de IA?
- Minimização: telefone e e-mail nunca vão para o modelo; guardar só os últimos 12 posts, com legenda cortada; imagem não é guardada.
- `nao_contatar` vale acima de tudo, em todo caminho de envio.

## 11. Testes

- `node --test`, na pasta `test/`, com o banco de teste montado pelo próprio teste numa pasta temporária.
- Simulador no lugar do `fetch`: reconhece o tipo de pedido (classificação, critérios, porquê, convite, revisão, lote) e responde no formato esperado, inclusive com casos ruins de propósito (número fora do bloco, post citado que não existe, instrução escondida na legenda).
- Nenhum teste chama o modelo de verdade nem a internet.
- Testes que definem pronto: o caso do brief (30 pedidos, 18 servem, 5 barrados no frescor, reposição pedindo aprovação); o teto nunca ultrapassado com chamadas e lotes ao mesmo tempo; a trava sobrevivendo a reinício; leitura falha que não sobrescreve nada; reimportação que não duplica nem apaga.

## 12. Fases

Ao fim de cada fase: testes passando e um resumo curto do que foi feito e do que ficou de fora. Fase que gasta dinheiro ou publica espera o ok do dono.

| Fase | Entrega | Pronto quando |
|---|---|---|
| 0 | Plano | o dono aprova |
| 1 | Esqueleto: servidor, usuários e papéis, login, banco com migração, estado, eventos com usuário, saúde, backup, painel com login, verificador, testes | sobe local e o login continua valendo depois de reiniciar |
| 2 | Base: importação, semente fictícia, ficha, busca, filtros, exportação | 2 mil criadores fictícios importados e reimportados sem duplicar nem perder campo |
| 3 | Claude: porta única, preços com faixa e cache, lote, trava total, livro por campanha | teste simulado prova que o teto nunca é ultrapassado e que a trava sobrevive a reinício |
| 4 | Classificação: taxonomia, pré-filtro, lote, prova, correção humana | acerta uma amostra rotulada à mão, com custo por perfil medido |
| 5 | Briefing e match: critérios, filtros, nota, frescor, porquê, lista honesta | o caso do brief passa |
| 6 | Validação: decisões, histórico, pedir mais nomes | toda decisão aparece no histórico com usuário e hora |
| 7 | Convites: bloco fixo, abertura, travas, abrir no aplicativo, status, lembrete, reposição | convite ruim simulado é barrado; o bom abre o link certo no computador e no celular |
| 8 | Impacto | os números batem com o livro de gasto e com as campanhas de teste |
| 9 | Piloto real | só com aval do jurídico e do dono: amostra real, rodada medida, custo estimado antes |
| 10 | Publicação | só com o "sobe" do dono: `/saude` responde e o log mostra chave e gasto |

## 13. O que vem da arquitetura de origem

O código de origem não está neste repositório. Quem tiver acesso a ele lê o módulo equivalente antes de escrever o daqui, sem alterar nada lá; quem não tiver, segue esta especificação.

| Destino | Módulos de origem |
|---|---|
| Quase igual | o padrão do banco (`db.js`, com o esquema daqui), a porta única (`orcamento.js`, com Haiku 5.5, cache e lote), `trava.js`, `csv.js`, `xlsx.js`, `web.js`, `telefone.js`, `verificar-ui.js` e, do servidor, cabeçalhos, tabela de rotas, molde de rodada em segundo plano, rotina com a última execução no banco e backup |
| Adaptar | o módulo de campanha (vira o convite com bloco fixo), o da Task Force (vira o porquê e a abertura, com revisão e checagem de citação), o de mensagens (travas e cadência), a fila (por campanha e por vendedor), o de nicho (vira o pré-filtro), o de identidade (vira a conferência de frescor), o de Instagram (só conferência pontual) e o padrão da caça por prova (vira a prova de marca de referência) |
| Fora | descoberta e medição do YouTube, Telegram, motor de contato e pesquisa de contato na web (aqui o contato vem do opt-in), pontuação por alvo, cadência de prospecção fria e as campanhas específicas da origem |

Mudanças em relação à origem: login por pessoa em vez de senha única; lista e contagens por SQL em vez de carregar a tabela inteira; datas no fuso de Brasília; cache cobrado pelo preço certo; tabela de preços com o Haiku 5.5 e a faixa de 100 mil tokens; configuração atual do Railway; testes dentro do repositório; módulos menores.

## 14. Custo estimado

Ordem de grandeza, a medir na amostra de 200 antes de qualquer rodada grande:
- Classificar os 250 mil perfis só com texto, no Haiku 5.5 em lote (cerca de 1.500 tokens de entrada e 300 de saída por perfil): US$ 40 a 65.
- Com 3 imagens por perfil: perto do dobro. No Sonnet 5.5: umas 20 vezes mais.
- Uma campanha (porquê de 100 finalistas e 30 convites): poucos dólares, contra contratos de R$ 5 a 10 mil.
