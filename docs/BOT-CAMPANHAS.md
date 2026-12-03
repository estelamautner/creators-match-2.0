# Bot de campanhas de seeding

Em **Campanhas**, crie uma campanha e salve o **Briefing**. Em **Bot de campanha**, informe a data de início, a oferta, a modalidade (produto ou visita), a hashtag exclusiva e o perfil da marca em cada rede desejada. O bot acompanha uma campanha desde o primeiro convite. Campanhas que já iniciaram uma lista na base continuam no fluxo original.

## Operar uma campanha

1. Em **Descoberta de perfis**, confira a evidência de `#publi` e o motivo da classificação. A busca usa as legendas e a taxonomia de nichos do projeto. A faixa do briefing pode restringir o público dentro do teto de 30.000 seguidores. Perfil privado, contagem desconhecida, hashtag parecida ou nicho sem evidência ficam fora da seleção. A cidade de residência declarada tem prioridade, seguida pelas cidades próximas indicadas pela marca. Uma visita mencionada em um post não estabelece residência.
2. Em **Dados de contato e residência**, registre a origem da autorização para convidar. Os perfis encontrados fora da base entram em avaliação. Um opt-in de Instagram já documentado na base também habilita o contato assistido. Se dois perfis pertencem à mesma pessoa, informe o mesmo identificador nas duas redes antes dos convites.
3. O bot ordena os perfis por compatibilidade e reserva até a meta de aceites. A fila se atualiza com novos candidatos, recusas e convites cujo prazo venceu. O prazo começa no envio confirmado. O padrão é de quatro dias de calendário e pode ser ajustado no briefing. Um perfil com convite encerrado não recebe um novo convite na mesma campanha.
4. Para envio assistido, copie a mensagem, abra a rede na conta da marca e registre o envio. A mensagem oferece a experiência e a oportunidade de visibilidade. Para envio automático, conecte a conta da marca e registre a conversa iniciada pelo criador. A integração usa o ID de destinatário específico do Instagram (IGSID) ou o ID da conversa do TikTok, além do horário da última mensagem recebida. Um @ público não fornece esses IDs. Em caso de entrega incerta, confira a caixa de mensagens antes de confirmar o envio ou voltar ao modo manual.
5. Pelo link pessoal, o criador pode aceitar, recusar ou pedir para sair. A marca também pode registrar a resposta recebida em conversa. Depois do aceite, a equipe combina o endereço ou o agendamento diretamente e registra a logística no painel.
6. No 15º dia após o início da campanha, o bot coloca a confirmação de recebimento ou de visita na fila. Se houver atraso, o participante pode informar a pendência. A confirmação positiva libera o conteúdo com a @ da marca e a hashtag da campanha. Cada participante tem até o fim do 15º dia após sua própria liberação. Os dois prazos usam o calendário de São Paulo.
7. O criador pode enviar o link e o alcance exibido nos Insights. O link fica aguardando conferência de autoria, data e marcações. A partir do prazo de publicação, a rotina consulta os feeds e os links indicados. Uma segunda leitura após o fechamento do dia cobre postagens na data limite. A equipe também pode conferir um post e informar os números pelo painel.
8. Em **Baixar relatório Excel**, as abas **Resumo**, **Participantes** e **Conteúdos** mostram a campanha, os prazos, os links e as métricas. A taxa de postagem usa os aceites como denominador. O alcance é a soma do alcance informado por post, com possível sobreposição de público. A taxa de engajamento divide curtidas e comentários por alcance nos mesmos posts com dados completos. Visualizações, compartilhamentos e salvamentos têm colunas próprias. Uma célula vazia indica métrica indisponível. Zero informado continua zero.

## Experimentar sem credenciais

Com Node 22 ou superior, execute `npm start` e entre no painel local. Crie uma campanha, preencha o briefing e marque **Campanha de demonstração com dados fictícios** ao ativar o bot. **Carregar perfis fictícios** cria perfis compatíveis com o nicho escolhido. Em **Preparar envio**, abra a página do criador para experimentar o aceite.

Para experimentar a etapa de recebimento no mesmo dia, use no briefing de demonstração uma data de início de pelo menos 15 dias atrás. O prazo para publicar começa na confirmação. A demonstração mantém as integrações externas desligadas.

## Conectar as redes

As credenciais ficam nas variáveis do serviço. A configuração atual atende uma conta de marca por rede em cada instalação. A @ configurada precisa coincidir com a @ da campanha para o bot usar aquela conta.

| Variável | Uso |
|---|---|
| `MODASH_TOKEN` | Acesso contratado e habilitado aos endpoints RAW de Instagram e TikTok. Habilite a coleta nas campanhas desejadas. |
| `BOT_LIMITE_LEITURAS_DIA` | Limite compartilhado de chamadas externas de leitura por dia. Padrão de 120. O valor zero interrompe as leituras. As tentativas contam para o limite. |
| `BOT_URL_PUBLICA` | Origem HTTPS da aplicação com o portal do criador. No Railway, `RAILWAY_PUBLIC_DOMAIN` também é aceito. Localhost pode usar HTTP. |
| `BOT_IG_MARCA`, `BOT_IG_ID`, `BOT_IG_TOKEN` | @, ID e token da conta profissional da marca com acesso de mensagens no Instagram Login. |
| `BOT_TT_MARCA`, `BOT_TT_ID`, `BOT_TT_TOKEN` | @, `business_id` e token autorizado para o TikTok Business Messaging. |
| `SEGREDO_SESSAO`, `DATA_DIR` | Segredo estável usado para assinar os links e volume persistente do SQLite. |
| `ROTINA_H` | A rotina do bot verifica as pendências a cada cinco minutos enquanto o serviço está ativo. O valor zero desliga os agendamentos para testes. |

A busca de `#publi` consulta uma amostra paginada dos feeds de hashtag. Ela enriquece os autores com dados de perfil e posts recentes, com cache curto e cota compartilhada. A leitura financeira do Claude tem teto próprio no projeto e a trava total também interrompe o tráfego externo do bot. **Registrar perfil conferido** permite usar evidências coletadas pela equipe. O envio automático exige uma conversa válida, o opt-in registrado e a janela do canal. Respostas em texto livre na caixa de mensagens da marca são registradas pelo operador. Respostas pelo portal entram diretamente no acompanhamento.

As consultas de posts alcançam publicações acessíveis no feed e nos links informados. Stories expirados e conteúdos indisponíveis exigem conferência da equipe com a evidência do criador. Uma leitura parcial ou falha fica identificada no painel e no Excel.

Referências de integração

- [Feed de hashtag do Instagram](https://docs.modash.io/products/raw_api/openapi_doc/raw/instagram-raw-data/instagramrawcontroller_hashtagfeed)
- [Feed de hashtag do TikTok](https://docs.modash.io/products/raw_api/openapi_doc/raw/tiktok-raw-data/tiktokrawcontroller_challengefeed)
- [API do Instagram, coleção oficial da Meta](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api)
- [Envio a uma conversa do TikTok Business Messaging](https://business-api.tiktok.com/portal/docs/send-a-message-to-a-conversation/v1.3)
