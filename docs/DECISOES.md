# Decisões

Formato: data, decisão, motivo. Decisão nova entra no topo da sua seção.

## Pendentes

| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| 1 | Objetivo da construção | A: demo com dados fictícios agora e piloto real depois. B: só a demo da residência. C: direto ao piloto com a base real | A | fase 2 em diante |
| 2 | Como os convites saem | A: o vendedor envia na v1 e o agente faz o resto. B: envio automático por canal oficial depois de aprovar o lote, com confirmação de entrega. C: simulado | A | fase 7 |
| 3 | De onde vem o conteúdo dos perfis | A base do cliente já traz posts e legendas. Só traz @ e seguidores (precisa de API oficial ou fornecedor). Não se sabe ainda | perguntar ao cliente | fase 4 |
| 4 | Faixa de seguidores | O "25" da entrevista quer dizer 25 mil? | 1 mil a 25 mil, ajustável por campanha | não bloqueia |
| 5 | Data da apresentação na residência | | | define o ritmo |

## Onde o produto difere do brief (conferido em 27/11/2026)

O brief (`docs/brief/`) é a referência. Tudo o que ele pede nas telas, na validação humana e no caso de teste está construído, inclusive o que faltava até esta data: a data da última classificação em cada nome, "Pausar convites", "Preparar convites" na tela da lista e "Salvar rascunho". Diferenças que ficam, cada uma com o motivo:

| O brief pede | O produto faz | Por quê |
|---|---|---|
| Interface em inglês (prompt do Lovable) | Interface em português | Regra do dono no `AGENTS.md`: o usuário é vendedor brasileiro. Pendente: o dono confirma ou pede inglês para a banca |
| Plataforma convida sozinha (agente para convites) | Prepara, confere as travas e abre o aplicativo; quem envia é o vendedor | Pendente 2, assumida A: envio automático só depois da LGPD resolvida e por canal oficial |
| Convites simulados | Criador fictício nunca abre aplicativo; as respostas são registradas à mão | Mesmo efeito na demonstração, sem mensagem para gente real |
| 15 registros fictícios (Creator 001 a 015), sem login e sem banco | 2 mil fictícios, login por pessoa, banco | O prompt do Lovable é para um protótipo; este é o produto para piloto |
| Energia sempre na tela, como estimativa | Só mostra energia com um fator de fonte conhecida (`FATOR_ENERGIA_WH_POR_MTOK`) | Regra do `AGENTS.md`: número sem fonte fica fora. Pendente: o dono escolhe o fator e a fonte |
| Custo de IA contra receita | Os dois no mesmo painel, sem divisão | Custo em dólar e receita em real; o painel não busca câmbio |
| Painel de impacto atualiza a cada decisão | Atualiza a cada vez que a tela abre | Leitura direta do banco, sem cache |

## Tomadas

- **07/12/2026, experiência de briefing e convites.** Do [protótipo no Lovable](https://lovable.dev/projects/2dba62ee-1ced-464f-a986-706533e55ac5) entram o briefing em texto livre na primeira tela, o progresso de aceites e a aderência por criador na fila de convites. O [prompt da residência](brief/creator-match-concept-brief.md#part-3--lovable-prompt) continua como referência do fluxo de revisão e reposição. O prompt de extração de critérios em [lib/briefing.js](../lib/briefing.js) orienta a separar objetivo, nicho, marcas, localização da busca e condições operacionais. A nota exibida vem do ranking do Creators Match. No bot de seeding, a descoberta usa a evidência de `#publi`, o teto de 30 mil seguidores e a prioridade para residência na cidade do briefing ou em cidade próxima indicada pela marca. A preparação de convites segue o fluxo de revisão da lista da base ou a autorização de contato do bot, conforme a campanha.

- **27/11/2026, publicação:** o dono deu o "sobe" para o Railway. O primeiro admin nasce pela tela de primeira instalação, com um código de uso único escrito no log, porque `railway run` roda na máquina local e não alcança o volume do servidor.

## Assumidas por falta de resposta em 26/11/2026

O dono não respondeu às pendentes 1, 2 e 4 até a construção começar. A construção seguiu a recomendação de cada uma; valem até ele mudar.

- **Pendente 1, objetivo:** A. Demo com os dados fictícios da semente agora; piloto real (fase 9) só com o aval do jurídico do cliente e do dono.
- **Pendente 2, convites:** A. Na v1 o vendedor aperta Enviar no próprio aplicativo; o sistema prepara, confere as travas, abre o aplicativo com o texto, acompanha, lembra e propõe reposição pedindo aprovação. Envio automático só por canal oficial, com lote aprovado e confirmação de entrega, e só depois de a LGPD estar resolvida.
- **Pendente 3, conteúdo dos perfis:** continua aberta. Ler o Instagram pelo servidor em escala é bloqueado e fere os termos da plataforma. Até o cliente responder, a importação de posts por CSV ou XLSX é o coletor, e a semente fictícia faz o papel da base.
- **Pendente 4, faixa:** 1 mil a 25 mil seguidores, ajustável por campanha.
- **Pendente 5, data da apresentação:** desconhecida.
- **Dependência:** zero pacotes do npm. O Claude é chamado por `fetch` nativo, sem o SDK, para o simulador dos testes e a trava total valerem do mesmo jeito em toda chamada. Muda a regra 12 do `AGENTS.md`, que antes abria exceção para o SDK.
- **Lembrete:** um só, no meio do prazo de resposta (padrão de 4 dias, lembrete no dia 2). No fim do prazo o convite vira "sem resposta" e a vaga volta para reposição.
- **Custo à vista:** o gasto contra o teto fica no topo do painel o tempo todo; o painel de impacto lê o custo da tabela `gastos_ia`, uma linha por chamada.

## Assumidas na fase 0 (26/11/2026)

Valem até o dono mudar.

- A unidade de trabalho é a campanha, não o criador.
- Um usuário por pessoa, com papel (vendedor, gestor, admin). Cada decisão registra quem fez. "Escalar" vai para o gestor.
- Painel em português. Seletor em inglês só se a banca da residência pedir.
- Construção com uma semente fictícia de 2 mil criadores que reproduz o caso de teste do brief.
- Classificação em lote (Batch API) com o Haiku 5.5, só texto. Imagem só para finalistas ou para perfil com pouco texto.
- Busca e filtros no banco (SQL com índice e FTS5), nunca a tabela inteira em memória.
- Teto de gasto de US$ 50 no total, com o custo de cada campanha à vista. Classificar a base inteira só com ok do dono e custo estimado antes, medido numa amostra de 200 perfis.
- Convite com um lembrete dentro do prazo de resposta do briefing (padrão: lembrete em 2 dias, encerra em 4). Depois a vaga volta para reposição.
- Canais de convite, na ordem: WhatsApp, e-mail, Direct do Instagram, só os que o criador deu no opt-in.
- O convite é assinado pelo vendedor logado, com nome e empresa numa frase fixa.
- Hospedagem no Railway com a configuração atual do Railway (Infrastructure as Code): a configuração por `railway.json` deixou de ser lida em 01/12/2026.
- O repositório é privado e não inclui o código do painel de origem, que pertence a outra frente de trabalho do dono. O prompt de origem (`PROMPT-NOVO-PROJETO.md`) o dono pediu para entrar, em `docs/origem/`: ainda falta copiar (veja o README).

