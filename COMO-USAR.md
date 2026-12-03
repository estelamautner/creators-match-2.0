# Como usar o Creator Match

O dia a dia em poucos botões. A regra de ouro: o sistema prepara, você decide e você envia.

## Subir na sua máquina

```
node --version          # precisa ser 22 ou mais novo
node scripts/usuario.js criar --nome "Seu Nome" --email voce@empresa.com --papel admin
npm run semente         # 2 mil criadores fictícios e a campanha de exemplo
npm start               # abre em http://localhost:4700
```

A senha é pedida no terminal, sem eco. Não há `npm install`: o projeto não usa pacote nenhum.

## O dia a dia do vendedor

1. **Campanhas.** A tela inicial. Cada campanha mostra o próximo passo num botão azul: clique nele.
2. **Briefing.** Cole o texto da marca e clique em "Sugerir critérios". A sugestão aparece ao lado e não vale nada até você conferir e salvar. Escreva o bloco fixo do convite (entregáveis, cachê, datas, prazo): ele sai igual em todos os convites, e o modelo nunca mexe em número. "Salvar e buscar nomes".
3. **Match (opcional).** Mostra quanto cada perfil da base bate com a campanha, em porcentagem: 90% ou mais, 80% ou mais e assim por diante. Clique numa faixa, marque os perfis que quiser e clique em **Juntar à lista**. Eles entram na Lista como "a decidir", e você aprova como os outros. Aviso amarelo é para conferir (fora da faixa, nicho vizinho, pode ter mudado de assunto); vermelho impede entrar (sem consentimento, pediu para sair, concorrente). Na ficha de um criador, você vê quanto ele bate com cada campanha aberta.
4. **Lista.** Diz quantos servem de verdade ("18 de 30 servem") e o que afrouxar para achar mais. Cada nome vem com nota, componentes, o porquê e os posts que provam. Decida cada um:
   - **Aprovar:** segue para o convite.
   - **Corrigir:** o nome está errado. Se for o nicho, vira rótulo humano na base e o erro não volta.
   - **Escalar:** vai para um gestor, com o motivo.
   - **Descartar:** sai desta campanha, sem mexer na base.
   Nomes barrados porque mudaram de assunto ficam no fim, com o motivo; só entram com motivo escrito.
5. **Convites.** "Preparar convites" escreve um para cada aprovado. Abra um por vez, ajuste o texto se quiser e clique em **Copiar e abrir**: o servidor confere as travas, copia o texto e abre o WhatsApp, o e-mail ou o Direct. Envie você mesmo e clique em **Enviei, próximo**. Quando a pessoa responder, registre: aceitou, recusou, sem resposta ou pediu para sair.
6. **Valor.** Quando a marca fechar, lance o valor do contrato. Entra no painel de impacto.

## Travas dos convites

- Vermelho é bloqueio: o convite não abre até corrigir. Exemplos: sem a sua assinatura, sem a frase de saída, citando concorrente, número diferente do bloco.
- Amarelo é aviso: abre, mas confira.
- Sem assinatura, todo convite seu é barrado. Escreva a sua em "Minha conta" (clique no seu nome no topo).
- Uma pessoa recebe no máximo um convite por campanha. Quem pediu para sair nunca mais recebe nada, por nenhum caminho.
- Criador fictício da semente nunca abre aplicativo: serve para demonstrar.

## O que roda sozinho

Uma vez por dia (`ROTINA_H`): backup do banco, conferência dos lotes de classificação, convites que passaram do prazo viram "sem resposta" e, quando falta aceite, o sistema propõe nomes novos para as vagas. Ele só propõe: os nomes entram na lista como "a decidir" e esperam você.

O lembrete fica pronto no meio do prazo de resposta (no padrão de 4 dias, no dia 2). Ele aparece como "lembrar hoje" na lista de convites.

## Teto de gasto

O topo mostra o gasto com o Claude contra o teto (padrão US$ 50). Antes de cada chamada o sistema reserva o pior caso; se não couber, não chama. Bateu o teto, liga a **trava total**: faixa vermelha no topo e nada mais é lido nem gerado. Ver, decidir, abrir convites já escritos e exportar continuam. Só destrava aumentando `TETO_GASTO_USD` acima do teto atual.

Sem `ANTHROPIC_API_KEY`, o sistema funciona com a classificação por palavras e o texto de convite por molde, sem custo.

## Papéis

- **Vendedor:** vê e mexe só nas próprias campanhas.
- **Gestor:** todas as campanhas, recebe escalonamentos, importa, classifica e exporta a base.
- **Admin:** tudo isso, mais usuários e a semente fictícia.

## Variáveis

Veja `.env.example` e a tabela em `docs/ESPECIFICACAO.md`, seção 4. Segredo só em variável de ambiente, nunca em arquivo.
