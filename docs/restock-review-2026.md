# Restock Review 2026

Nov 1, 2026 · @lucca · [doc original](https://claude.ai/artifact/9pucNr9wSMjYjkkm1dbqoH)

## Resumo

O Restock Review 2026 troca a página longa de rolagem por stories em tela cheia, com imagens prontas para compartilhar. Em 2025, só 242 das 912 pessoas que usaram o restock receberam o Review (27%), e a página do Review não tinha botão de compartilhar.

As metas desta edição:

- Gerar o Review para todo mundo que tem sessões em 2026 e comprou pelo menos um item, sem fila de espera (998 pessoas com sessões até outubro; 1.057 até 02/12).
- Fazer o compartilhamento ser o produto: imagem de story de cada slide.
- Medir tudo no Umami desde o primeiro dia, o que não aconteceu em 2024 nem em 2025.
- Lançar por volta de 15/12, antes das festas, com os dados que chegaram de 01/01 a 06/12 (corte final). O que chegar a partir de 07/12 fica de fora e não há atualização depois.

Trabalho na branch `feat/restock-review-2026`.

Em 13/11/2026 começou a análise para ampliar o escopo a quem não usa o restock e a deslogados (seção Ampliação do escopo). Em 18/11/2026 o Review passou a ter dois capítulos: **Neopia em 2026**, aberto a todos, e **Restock**, para quem tem sessões (desde 02/12, só quem comprou pelo menos um item). O capítulo Pessoal foi descartado (seção Capítulos).

## Status

Atualizado em 06/12/2026. Esta seção é o retrato atual: o que já foi feito, o que está fechado e o que falta até o lançamento em 15/12. As seções seguintes guardam a análise e o histórico de cada decisão.

| Área | Situação |
| --- | --- |
| Demo dos dois capítulos (`/demo`) | Pronta, com dados reais no capítulo 1 (até 13/11) e de exemplo no capítulo 2 |
| Página final (`/review`; em PT, `/pt/review`) | Pronta: contagem regressiva até 15/12, depois os capítulos com os dados de quem está logado |
| Slides de resultado e imagens para compartilhar | Prontos nos dois capítulos |
| Regra do tipo de restocker | Fechada em 02/12 |
| Script em lote do Restock | Pronto e testado com 25 pessoas; nada gravado no banco |
| Script do capítulo 1 | Pronto; rodada completa em 04/12 sem consulta acima de 60 s |
| Eventos no Umami | Prontos (5 eventos) |
| Página pública do resumo da comunidade | Não entra em 2026 (decidido em 04/12) |
| Divulgação no site | Em aberto, para depois |
| Textos | Quiz com partes "em revisão" |
| Branch atualizada com a `main` | Feito em 06/12 (dashboard do restock no App Router, Restock Summary, limpeza de dependências) |

### O que já foi feito

**Base e player** (02/11 a 25/11)

- Análise das edições 2024/2025 e este plano (02/11). Protótipo visual dos slides e do story: [canvas de design](https://claude.ai/artifact/7C3ej8ddMrWbRHqfKznqrc).
- Rota `/demo` (`app/[locale]/demo/page.tsx`), com `noindex`/`nofollow`. Abre a lista de capítulos (`ReviewHub.tsx`): o capítulo 1 usa dados reais de 2026 e o capítulo 2 usa os dados de exemplo de `MOCK_REVIEW` (`mockData.ts`).
- Player genérico (`StoriesPlayer.tsx`), usado pelos dois capítulos:
    - Tela cheia por cima do site. No desktop o slide ocupa a altura toda; abaixo de 500px de largura, a largura toda, sem bordas.
    - Slide desenhado em 405×720 e escalado para caber na tela.
    - Navegação por toque (terço esquerdo volta, o resto avança), setas do teclado e botões, com barra de progresso. "Capítulos" (ou Esc) volta para a lista. A navegação usa atualização funcional do índice, para toques rápidos não pularem menos slides.
    - Conteúdo que não cabe encolhe para os botões não saírem do slide (`FitContent`). Os slides de resultado não encolhem: têm altura fixa (abaixo).
    - Títulos de uma palavra só (tipos e stories compartilháveis) diminuem a fonte em vez de quebrar a linha.
- Compartilhar em todo slide, menos nos de compartilhar: gera a imagem do próprio slide em 1080×1920, sem barra de progresso nem botões, com Baixar, Copiar e Enviar (`useShareImage` e `SharePreview`, via `html-to-image` no navegador).
- Tema e fontes em `reviewTheme.ts`: Bricolage Grotesque, DM Sans e Silkscreen via `next/font/google`.
- Textos em EN e PT nos namespaces `RestockReview`, `ReviewGeneral` e `ReviewLanding`, com números abreviados (k, m, bi e tri em PT; k, m, b e t em EN) e datas no formato de cada idioma.

**Capítulo 1: Neopia em 2026** (`GeneralSlides.tsx` e `generalData.ts`, 18/11 a 04/12)

- 22 passos: abertura, 7 perguntas do quiz de personalidade, 10 slides de dados (a fronteira entrou em 08/12), 2 perguntas bônus (maior alta e maior queda), resultado e compartilhar. Cada pergunta vem logo antes do slide de dados do mesmo tema (seção Quiz de personalidade).
- Ordem: abertura → (hora livre) números do ano, mais vistos, mais abertos → (proposta de troca) NC mais trocados → (item dos sonhos) leilões → (100m NP) inflação, fronteira → (SDB) álbum de selos → (pool do quest log) efeito quest log → (livros) corrida dos livros → bônus → resultado → compartilhar.
- Os números vêm de `app/[locale]/review/general-2026.json` (desde 04/12), gerado pelo script do capítulo 1 (seção Plano técnico). O JSON de hoje tem dados até 13/11.
- **Mais vistos** (04/12): ranking por pageviews da página do item, que é o que o slide diz. O `/metrics` do Umami conta visitantes; o ranking usa o `/metrics/expanded`. Até 13/11, o top 5 é o mesmo nas duas contagens.
- Quiz com 4 tipos (Investidor, Colecionador, Fashionista e Neopiano Raiz). A resposta pode ser trocada até o fim. Empate vai para o tipo escolhido na última pergunta respondida entre os empatados. Quem pula alguma pergunta recebe o resultado genérico.
- **Resultado** (02/12):
    - Arte do tipo com altura fixa de 145px, com o nome por cima e um degradê embaixo.
    - Depois, a descrição, a piada e o dado do ano.
    - No rodapé, quantas respostas a pessoa deu para cada tipo (n/7).
    - O slide nunca muda de tamanho: a altura da arte foi medida no pior caso (Investidor em PT, 545 de 549px).
- **Imagens dos tipos** (02/12): Investidor `images/nigel_car.gif`, Colecionador `games/new_tradingcards/lg_stamp_jubilee_2006.gif`, Fashionista `games/clicktoplay/fg_805.gif`, Neopiano Raiz `images/beta/beta-exit.jpg` (todas em images.neopets.com).
- **Imagem para compartilhar** (02/12): carta colecionável (`TypeTradingCard` em `ReviewShare.tsx`) com a arte do tipo, o nome, o ano, a piada como texto da carta, as respostas por tipo, o convite para fazer o quiz e itemdb.com.br. O resultado genérico usa o logo do itemdb no lugar da arte.
- Debug na demo: atalhos no canto da tela para o resultado de cada tipo e o genérico.

**Capítulo 2: Restock** (`ReviewSlides.tsx`, `ReviewStories.tsx`, `ReviewShare.tsx`, `mockData.ts`, 02/11 a 04/12)

- 11 slides, nesta ordem:
    1. Abertura.
    2. Horas, sessões e lojas.
    3. Loja do ano.
    4. Item favorito.
    5. Compras mais valiosas.
    6. Compra mais rápida.
    7. O que escapou.
    8. Mapa de calor.
    9. Comunidade.
    10. Tipo de restocker.
    11. Compartilhar.
- **Compra mais rápida sem dado** (04/12): quem não tem compra com horário de restock confiável (`fastest` nulo) não vê esse slide, e fica com 10 (`getRestockSlides` em `ReviewStories.tsx`). Se a pessoa for Sniper, a imagem do tipo usa o lojista da loja principal.
- **Mapa de calor sem melhor dia** (04/12): sem dia com lucro (`bestDay` nulo), o mapa continua, sem o card do melhor dia e sem o dia destacado.
- **Comunidade:** usa a métrica em que a pessoa foi melhor. Abaixo de 50%, mostra um texto neutro (`getBestPercentile`).
- **O que escapou:** quem não perdeu nenhum item vê "Nada escapou", com um 0 grande (02/12). Se a pessoa perdeu itens, mas nenhum tem preço, o slide mostra o item sem a linha de NP.
- **Tipo de restocker:** 6 tipos com texto próprio. Os textos começaram como rascunho em 25/11 e o EN foi revisado em 26/11. Desde 02/12:
    - arte com altura fixa de 208px, com o nome por cima;
    - percentil da pessoa em cada estilo no rodapé, com o dela primeiro;
    - os chips do texto saíram (repetiam slides anteriores).
- **Imagens dos tipos** (02/12):
    - Big Hits `caption/caption_1154.jpg`
    - Lucros Honestos `caption/caption_1324.gif`
    - Sniper `caption/caption_1442.gif`
    - Maratonista `caption/caption_981.gif`
    - Explorador `images/beta/beta-exit.jpg` (a mesma do Neopiano Raiz)
    - Fiel à loja usa a imagem do lojista da loja principal da pessoa.
- **Imagem para compartilhar** (02/12): a mesma carta colecionável do capítulo 1, com @username, a arte, o texto do tipo, os percentis ("Percentil na comunidade") e itemdb.com.br/restock com o período.
- Debug na demo: atalhos que pulam para o slide do tipo com cada resultado (`withType` em `ReviewStories.tsx`).

**Página final** (`app/[locale]/review/page.tsx`, `ReviewLanding.tsx`, `ReviewPrelaunch.tsx`, 02/12 a 04/12)

- Antes de 15/12 às 17:00 UTC, 14:00 BRT (`REVIEW_LAUNCH_AT_MS`, o mesmo horário do lançamento do teaser da home), mostra a contagem regressiva e a enquete de leilão (`/api/review-2026/poll`). A contagem usa o relógio do servidor e recarrega a página quando chega a zero.
- Depois do lançamento:
    - quem está logado e tem a linha de `RestockWrapped` (`dateType = '2026'`) vê os dois capítulos;
    - quem está logado sem essa linha vê só o capítulo 1;
    - quem está deslogado vê o capítulo 1 e o convite para fazer login (`/login?redirect=/review`).
- Admin pode ver os dois estados com `?preview=prelaunch` e `?preview=live`.
- Na página final, sem dados de exemplo, sem avisos de demo e sem debug (`demo={false}`).

**Eventos no Umami** (`reviewAnalytics.ts`, 02/12)

- Todos via `trackEventWhenReady`, com o capítulo (`general` ou `restock`). A demo não envia nada.
- `review-slide` (slide e total), `review-share` (ação, imagem do slide ou carta, número do slide), `review-answer` (pergunta e tipo escolhido), `review-trivia` (pergunta e se acertou) e `review-result` (tipo; no capítulo 1, também quantas respostas).

**Dados do Restock** (25/11 a 02/12)

- **Duração corrigida** (25/11): as abas simultâneas não somam mais o mesmo tempo (`getMergedDuration`), e intervalos de mais de 5 min sem refresh saem da conta (`getSessionActiveIntervals`), em `utils/restock.ts`. Vale também para o dashboard: desde 06/12, no dashboard novo do App Router (`app/[locale]/restock/dashboard/loadRestockDashboardStats.ts`), no período atual, no ranking de lojas e no resumo do período anterior (seção Bugs).
- **Regra do tipo de restocker fechada** (02/12), com simulação em 150 pessoas (seção Tipo de restocker).
- **Script em lote** (02/12), em `scripts/restock-review-2026/`. Está em quatro etapas e foi testado com 25 pessoas; nenhuma linha foi gravada no banco (seção Plano técnico). O resumo da comunidade vai para `app/[locale]/review/restock-community-2026.json`.

**Branch e commits**

- Branch `feat/restock-review-2026`, enviada em 04/12. Está 20 commits atrás da `main`.
- Commits:

    | Data | Commit | O que entrou |
    | --- | --- | --- |
    | 02/11 | `7e4e9b5d` | Plano e demo do Restock com dados de exemplo |
    | 13/11 | `a1723a3d` | Análise da ampliação do escopo |
    | 18/11 | `13802066` | Lista de capítulos e capítulo Neopia em 2026 |
    | 20/11 | `b77d517f` | Quiz de personalidade |
    | 25/11 | `387e9956` | Correção da duração das sessões |
    | 26/11 | `0b341bf8` | Tipos de restocker, compartilhar por slide e textos revisados |
    | 02/12 | `a0971cf0` | Arte e percentis nos slides de resultado, carta colecionável, Investidor |
    | 02/12 | `f015cf49` | Script em lote do Restock, regra do tipo e "Nada escapou" |
    | 02/12 | `a860b763` | Página final com contagem regressiva e enquete de leilão |
    | 04/12 | `695a1742` | Eventos no Umami, script do capítulo 1 e JSON |
    | 04/12 | `ab128043` | Capítulo 1 lendo o JSON, sem o slide de novatos, `fastest`/`bestDay` nulos, mais vistos por pageviews e leilões por mês |

- Fora do git, só na máquina local:
    - as explorações de design `/demo/result` e `/demo/share` (`ResultDirections.tsx`, `ShareDirections.tsx`, `RestockShareDirections.tsx`, `shareDemoParts.tsx`);
    - os scripts da simulação do tipo (`local-scripts/review-types/`);
    - as saídas do teste do lote (`local-scripts/restock-review-2026/`);
    - um `stash@{0}` da `main` com a demo de drops-pool, que não é do Review.

### O que está fechado

As decisões estão na seção Decisões, com data. Em resumo:

- **Quem vê:**
    - o capítulo 1 é para todo mundo; quem está deslogado termina com o convite para fazer login;
    - o capítulo 2 é só para quem tem sessões em 2026 e comprou pelo menos um item;
    - não há link público nem fila ou barreira de contribuição.
- **Dados:**
    - entra o que chegou até 06/12;
    - o lote roda a partir de 07/12;
    - não há reprocessamento depois;
    - o lançamento é em 15/12, às 17:00 UTC (14:00 BRT), junto com o teaser da home.
- **Onde guardar:** uma linha por pessoa em `RestockWrapped` (`dateType = '2026'`), sem migração. Os dados da comunidade ficam em JSONs no repo, ao lado da página: `general-2026.json` (capítulo 1) e `restock-community-2026.json` (resumo do Restock, hoje só para conferência).
- **Página pública do resumo da comunidade:** não entra em 2026.
- **Compartilhamento:** imagens geradas no navegador, sem `next/og`. Cada slide gera a sua, e o story final é a carta colecionável. O selo para petpage saiu.
- **Capítulo 1:** os 9 slides de dados e a ordem acima; as 7 perguntas, os 4 tipos, o desempate, o resultado genérico e o dado do ano de cada tipo; mais vistos por pageviews.
- **Capítulo 2:**
    - as definições de mapa de calor, melhor dia, o que escapou e lucro estimado;
    - a regra do tipo de restocker;
    - "Nada escapou" para quem não perdeu nada;
    - sem `fastest`, o slide da compra mais rápida sai; sem `bestDay`, o mapa fica sem o melhor dia.
- **Slides de resultado:** arte com altura fixa e percentis ou respostas no rodapé, sem encolher. As imagens de cada tipo também estão fechadas.

### O que falta

**Até 06/12 (antes do lote)**

1. **Inflação dos livros.** Com o preço do corte nos livros, a rodada de 04/12 (dados até 13/11) deu +160,5% na mediana dos livros e +43,1% nos Booktastic, contra +3,8% e −15,6% no JSON de hoje. O título do slide ("Os itens caros ficaram mais baratos") precisa ser revisto com os números finais.
2. **Nome longo nos rankings.** O "26th Anniversary Kougra Black Friday GBMC" agora vem do banco como "...Gift Box Mystery Capsule" e aparece nos slides de aberturas e de NC. Conferir a quebra de linha com os dados finais.
3. **Divulgação (em aberto, para depois):** onde o link do Review aparece no site (menu, home, dashboard do restock), a partir de quando e até quando. Hoje nada aponta para `/review`.

**07/12 a 09/12 (lote)**

1. Apagar as saídas do teste em `local-scripts/restock-review-2026/` (principalmente `extract.jsonl`, senão a extração pula as 25 pessoas do teste).
2. Rodar `extract.ts` (uns 20 min), `lookup.ts` e `build.ts`.
3. Conferir a distribuição dos tipos, alguns Reviews e o `restock-community-2026.json`.
4. Rodar `save.ts --apply` (Lucca; é o único passo que escreve no banco).
5. Capítulo 1:
    - exportar do Umami a resposta de `GET /api/websites/{id}/metrics/expanded?type=path&search=/item/&limit=5000`, de 09/03 ao corte, e a contagem do evento `omni-search`;
    - rodar `scripts/review-2026-general/build.ts --umami=<arquivo>`;
    - conferir as escolhas editoriais (bônus, exemplos, símbolos) com os candidatos que o script imprime;
    - commitar o `general-2026.json`.

**09/12 a 12/12 (testes)**

- Testar com os dados finais em EN e PT, no desktop e no celular (375px), pela `/review?preview=live` e `/pt/review?preview=live` (só admin).
- Conferir algum Review real sem `fastest` ou sem `bestDay`. Os dados de exemplo sempre trazem os dois.
- Conferir Baixar e Enviar e a imagem gerada num navegador comum. No navegador dos testes, só a cópia foi conferida.
- **Textos ainda em revisão no quiz:**
    - a abertura;
    - a descrição e a piada de cada tipo;
    - o texto do resultado genérico;
    - os símbolos dos tipos;
    - os nomes em EN.
- Fechar o conteúdo e o tom dos slides do capítulo 1 com a demo.
- **Card final compartilhável (anotado em 08/12, para depois):** o Lucca achou o card final de compartilhar meio ruim. Rever o visual depois.

**Antes do merge na `main`**

- Decidir o que fazer com as explorações de design (`/demo/result` e `/demo/share`): apagar ou guardar fora da branch.
- Decidir se a `/demo` sai ou fica (tem `noindex`).
- Trazer a `main` para a branch (20 commits) e abrir o PR.
- Voltar o `stash@{0}` (drops-pool) quando estiver na `main`.

## Retrospectiva 2024/2025

A edição 2025 foi uma cópia da 2024 com o ano trocado, e as duas alcançaram poucas pessoas. Números do banco (consultas de leitura em 01/11/2026):

|  | 2024 | 2025 |
| --- | --- | --- |
| Lançamento | 28/12/2024 | 30/12/2025 |
| Pessoas com Review processado | 138 (115 prontos) | 242 (231 com dados) |
| Pessoas que usaram o restock no ano | sem dado | 912 |
| Tempo com link no site | sem dado | ~3 semanas (saíram em 21/01/2026) |

Pessoas distintas com sessões de restock por mês (tabela `RestockSession`, consulta de 01/11/2026):

| Mês | 2025 | 2026 |
| --- | --- | --- |
| jan | 251 | 336 |
| fev | 255 | 297 |
| mar | 263 | 316 |
| abr | 257 | 321 |
| mai | 270 | 321 |
| jun | 274 | 368 |
| jul | 284 | 406 |
| ago | 290 | 372 |
| set | 278 | 366 |
| out | 314 | 332 |
| nov | 330 | |
| dez | 355 | |

O público do restock cresceu 62% do início de 2025 ao pico de julho de 2026, então o alcance do Review 2026 tende a ser maior se ninguém ficar na fila.

O Umami só começa em 09/03/2026 e não há nenhum evento do Review. Não sabemos quantos abriram, quantos chegaram ao fim nem quantos compartilharam. Como referência, o `/restock/dashboard` tem cerca de 2,5 mil visitantes por mês.

**O que funcionou**

- Dados que só o itemdb tem: item favorito, compra mais rápida, itens perdidos e o NP que deixou de ganhar.
- Tom bem-humorado ("Must be bots am I right?").
- O Restock Card do dashboard tem copiar, baixar e compartilhar nativo. Em 06/12 ele foi trocado pelo Restock Summary, gerado no servidor com `next/og` (`utils/restockSummary/renderRestockSummaryCard.tsx`).

**O que não funcionou**

- Página longa de rolagem (739 linhas), duplicada em `2024.tsx` e `2025.tsx`.
- Todo texto em inglês fixo. O namespace de tradução é carregado, mas não é usado.
- Nenhum botão de compartilhar na página do Review. O Restock Card é outra coisa, de um período qualquer, em 325×450, gerado no navegador.
- Entrada por fila de espera, com barreira de contribuição (precificar trades ou votar).
- O `CTACard` que divulgava o Review não é mais usado em lugar nenhum. Em 06/12 ele foi apagado, junto com as páginas `2024.tsx` e `2025.tsx`, o `RestockWrappedModal` e a API `pages/api/v1/restock/wrapped.ts`, na migração do dashboard para o App Router.

## Bugs e dívidas técnicas

O código atual tem seis problemas que precisam ser resolvidos antes de reaproveitar qualquer parte. O pior para os usuários é o tempo de restock inflado: a estatística de "tempo gasto" está errada para quem usa várias abas.

| # | Problema | Onde | Efeito |
| --- | --- | --- | --- |
| 1 | ~~Sessões em abas simultâneas são somadas na duração~~ **Corrigido em 25/11** (`getMergedDuration` em `utils/restock.ts`) | `calculateStats` (`pages/api/v1/restock/index.ts`) e, desde 06/12, `loadRestockDashboardStats.ts` (dashboard no App Router) | Média de 920 h por pessoa em 2025; máximo de 24.230 h, mais que as 8.760 h do ano. Em 2026, com a correção: média de 253 h → 92 h, máximo de 6.802 h → 1.590 h. Intervalos de mais de 5 min sem refresh também saem da conta (`getSessionActiveIntervals`): numa amostra de 150 pessoas, a média caiu de 102 h para 58 h e o máximo de 1.590 h para 775 h |
| 2 | O `create` da fila não passa `year` e grava o padrão 2024 | `getWrapped`, `pages/api/v1/restock/wrapped.ts` | 128 registros "2024 / não pronto" que o PATCH põe de novo na fila todo mês |
| 3 | Elegibilidade usa `lt: new Date(year, 11, 1)` e filtra por `addedAt` | `getWrapped` | Quem só tem sessões em dezembro fica de fora |
| 4 | Sem compras no ano, `favoriteItem` lança erro | `getWrapped` | A página mostra "An error occurred" |
| 5 | A fila processa 3 pessoas por execução, mês a mês | PATCH de `wrapped.ts` | O processamento de 2025 levou de 28/12/2025 a 21/01/2026 |
| 6 | `priceHistoryMap` é global no módulo e nunca é limpo | `wrapped.ts` | Memória do processo cresce a cada execução |

O histórico de 2024 e 2025 fica como está. As correções valem para o cálculo de 2026.

Situação em 02/12: o bug 1 foi corrigido no código compartilhado com o dashboard. Os bugs 2 a 6 ficam na fila antiga (`wrapped.ts`), que o Review 2026 não usa: o script em lote novo não tem fila nem processamento mês a mês, usa `startedAt` em NST até 06/12, deixa de fora quem não comprou nada e guarda os preços só durante a execução. O lote antigo também buscava o histórico de preços com o id errado (seção Plano técnico).

Situação em 06/12: a `main` apagou o `wrapped.ts` na migração do dashboard para o App Router, então os bugs 2 a 6 deixaram de existir no código. Os 128 registros "2024 / não pronto" continuam em `RestockWrapped`, mas nada os lê nem os põe de novo na fila. O dashboard novo tinha a própria conta de duração, ainda somando as sessões; a correção do bug 1 foi levada para ele no mesmo dia.

## Proposta 2026: stories e dados novos

O Review vira uma sequência de slides em tela cheia (9:16 no celular), avançando com toque ou setas. Cada slide mostra um dado, com animação curta, e o último traz o resumo com o botão de compartilhar. Sai a rolagem longa e a biblioteca `react-vertical-timeline`.

**Ordem dos slides (rascunho)**

1. Abertura: "Seu 2026 no restock", com o nome da pessoa.
2. Horas, sessões e lojas visitadas, com a duração já corrigida.
3. Loja do ano, com a imagem do lojista.
4. Item favorito: o que mais comprou.
5. Compras mais valiosas: top 5 com o preço na época.
6. Compra mais rápida.
7. "O que escapou": o item mais caro perdido e o NP que deixou de ganhar.
8. Mapa de calor de 01/01 a 06/12, com a maior sequência e o melhor dia.
9. Comparação com a comunidade: "mais rápido que 87% dos restockers do itemdb".
10. Tipo de restocker (a revelação).
11. Resumo e compartilhar.

**Tipo de restocker**

Uma categoria calculada a partir das sessões, pensada para ser a peça que a pessoa compartilha. Todos os dados já existem em `RestockSession` (timestamps, cliques, `haggle_timestamp`, loja). Nomes provisórios:

| Tipo | Critério |
| --- | --- |
| Big Hits | Proporção alta de compras com lucro de 100 mil NP ou mais |
| Lucros Honestos (EN: Honest Work) | Proporção alta de compras com lucro abaixo de 10 mil NP |
| Sniper | Tempo de reação entre os mais rápidos da comunidade |
| Maratonista | Sessões mais longas que a média |
| Fiel à loja | Uma loja concentra a maior parte do tempo (comparado a quem tem volume de sessões parecido) |
| Explorador | Muitas lojas diferentes no ano (comparado a quem tem volume de sessões parecido) |

Em 25/11 saíram a Coruja (a madrugada NST não é a madrugada de quem mora em outro fuso) e o Pechincheiro (89% das compras têm `haggle_timestamp`, então quase todo mundo seria pechincheiro). Entraram Big Hits e Lucros Honestos. Também em 25/11: limites de 10 mil e 100 mil NP aceitos; só entra nesses dois tipos quem tem pelo menos 20 compras com preço; em EN, Lucros Honestos é "Honest Work", com a piada "It ain't much, but it's honest work" no texto.

**Na demo (25/11):** o slide do tipo tem texto, imagem e chips próprios (os chips saíram em 02/12) para cada um dos 6 tipos (rascunho, em EN e PT), e o capítulo Restock ganhou atalhos de debug que pulam para o slide do tipo com cada resultado, como no capítulo Geral. O mock ganhou `avgSessionMinutes`, `bigHitShare` e `smallProfitShare`, que o lote vai ter que gerar.

**Player (25/11):** todo story, menos os de compartilhar, tem um botão de compartilhar que gera a imagem do próprio slide em 1080×1920 (Baixar, Copiar, Enviar), sem barra de progresso nem botões. O conteúdo que não cabe encolhe para os botões não saírem do slide (com os dados de exemplo, os slides 5 e 8 do Restock). Títulos de resultado com uma palavra só (tipos dos dois capítulos e dos stories compartilháveis) diminuem a fonte em vez de quebrar a linha.

Amostra de 25/11 (62 pessoas com pelo menos 20 compras com preço, lucro aproximado pelo preço atual menos o pago):

| Métrica por pessoa | p10 | p50 | p90 |
| --- | --- | --- | --- |
| Compras no ano | 59 | 343 | 2.197 |
| Lucro mediano por compra | 1,3 mil | 4 mil | 21,7 mil |
| Compras com lucro de 100 mil+ | 0% | 3% | 16% |
| Compras com lucro abaixo de 10 mil | 37% | 69% | 89% |

As proporções quase não dependem de quantas compras a pessoa fez (correlação de 0,14). Já a "parte do lucro que veio das 5 maiores compras" foi descartada, porque mede mais o volume de compras (correlação de −0,69) do que o estilo.

**Cálculo (decidido em 02/12):** todo mundo recebe um tipo, sem limites fixos.

1. Cada critério vira o percentil da pessoa (0 a 100) entre quem tem sessões em 2026:

    | Tipo | Métrica | Comparado com |
    | --- | --- | --- |
    | Big Hits | `bigHitShare` (compras com lucro de 100 mil NP ou mais) | comunidade toda |
    | Lucros Honestos | `smallProfitShare` (compras com lucro abaixo de 10 mil NP) | comunidade toda |
    | Sniper | Tempo de reação médio, mesma conta do dashboard (menor é melhor) | comunidade toda |
    | Maratonista | `avgSessionMinutes`, tempo ativo médio por sessão | comunidade toda |
    | Fiel à loja | `topShopShare`, parte do tempo ativo na loja principal | mesmo quartil de sessões |
    | Explorador | Número de lojas diferentes no ano | mesmo quartil de sessões |

2. O percentil é a parte da comunidade comparada com valor menor; valores empatados contam pela metade.
3. Big Hits e Lucros Honestos só entram com pelo menos 20 compras com preço. Os outros tipos não têm atividade mínima.
4. O tipo é o critério com maior percentil. Empates seguem a ordem de `RESTOCKER_TYPES`: Big Hits, Lucros Honestos, Sniper, Maratonista, Fiel à loja, Explorador.
5. No lote, o lucro usa o preço da época da compra (definição de 26/11). Os quartis de sessões saem da comunidade inteira, na segunda passada.
6. Quem não comprou nada não entra na comunidade nem recebe tipo (decidido em 02/12).

Fiel e Explorador são comparados só com o mesmo quartil porque as duas métricas acompanham o volume: quem usa pouco fica numa loja só e quem usa muito passa por muitas. Comparados com todo mundo, 9 de 17 pessoas com menos de 10 sessões eram Fiéis e 13 de 22 com 500 ou mais eram Exploradores. Medir o Explorador pela divisão do tempo entre lojas (número efetivo de lojas) quase não mudou isso (10 a 11 de 22) e foi descartado.

Simulação de 02/12, com 150 pessoas sorteadas entre as 1.057 com sessões até 06/12 (lucro pelo preço atual):

| Tipo | Big Hits | Lucros Honestos | Sniper | Maratonista | Fiel à loja | Explorador |
| --- | --- | --- | --- | --- | --- | --- |
| Pessoas | 15% | 17% | 13% | 16% | 21% | 19% |

O percentil do tipo vencedor tem mediana 88, e 90% das pessoas ficam com 70 ou mais. Empates exatos no maior percentil: 4 em 150. Os cortes dos quartis de sessões na amostra foram 24, 67 e 244.

As consultas em `RestockSession` são lentas: a lista de pessoas sai só do índice `(user_id, startedAt, shop_id)` (3,7 s, sem ler `sessionText`) e as sessões são lidas uma pessoa por vez pelo índice de `user_id` (0,8 a 1,6 s cada, ~7 KB por sessão). O lote deve seguir o mesmo caminho.

## Compartilhamento

~~As imagens passam a ser geradas no servidor com `next/og`.~~ Decidido em 25/11: as imagens continuam sendo geradas no navegador (`html-to-image`). Em 06/12 a `main` tirou `@hugocxl/react-to-image` e `html-to-image` do `package.json` (sem uso depois do fim do Restock Card); a branch as devolveu, com as mesmas versões. Trocar por `next/og` só daria para as cartas de compartilhar, não para a imagem de cada slide, e ficou para depois do lançamento. Cada slide gera a imagem dele, e o story final de cada capítulo é a carta colecionável (desde 02/12; seção Status).

| Formato | Tamanho | Para quê |
| --- | --- | --- |
| Story | 1080×1920 | Instagram, TikTok e Discord |

O selo para petpage saiu do Review em 25/11 e não vai ser usado.

**Resumo da comunidade**

~~Uma página aberta a todos, "o restock do itemdb em 2026": total comprado por todos, item mais comprado e loja mais movimentada. Atende quem não tem Review, funciona como porta de entrada e ajuda no SEO.~~ Não entra em 2026 (decidido em 04/12).

## Plano técnico

O Review de 2026 é calculado uma vez, em lote, para todas as cerca de 1.000 pessoas com sessões no ano, e guardado pronto para leitura. A fila de espera, a barreira de contribuição e o PATCH mês a mês saem.

**Processamento**

1. Corrigir a duração em `calculateStats`: juntar os intervalos sobrepostos das sessões antes de somar. **Feito em 25/11**, e no dashboard novo (`loadRestockDashboardStats.ts`) em 06/12.
2. Script em lote, rodado a partir de 07/12, com os dados que chegaram de 01/01 a 06/12 (em NST). **Escrito em 02/12** (abaixo).
3. Para cada pessoa, salvar o agregado do ano, o mapa de calor diário, o melhor dia e o tipo de restocker. A maior sequência sai do mapa de calor, na página.
4. Uma segunda passada sobre os agregados calcula as distribuições da comunidade (percentis e quartis dos tipos) e o resumo público. **Feito no `build.ts`.**
5. Sem reprocessamento em janeiro: o que chegar a partir de 07/12 fica de fora do Review 2026.

~~Guardar o agregado anual provavelmente pede mudança no schema.~~ Decidido em 25/11: sem migração (seção Decisões).

**Script em lote (02/12):** `scripts/restock-review-2026/`, em quatro etapas rodadas da raiz do repo com `yarn tsx`. Os arquivos gerados ficam em `local-scripts/restock-review-2026/`, fora do git.

| Etapa | Arquivo | Banco | O que faz |
| --- | --- | --- | --- |
| 1 | `extract.ts` | leitura | Lista as pessoas só pelo índice de `RestockSession` e lê as sessões de uma pessoa por vez. Guarda tempo ativo, lojas, reação, dias com sessão, compras e itens perdidos, sem preços. Retoma de onde parou |
| 2 | `lookup.ts` | leitura | Nome e imagem dos itens, preços confirmados (`manual_check` nulo: o último antes de 2026 e os de 2026) e usernames |
| 3 | `build.ts` | nenhum | Monta o Review de cada pessoa (preço da época da compra), os percentis da comunidade e o tipo. Gera `reviews.jsonl` e o resumo da comunidade (resumo público e cortes usados), em `app/[locale]/review/restock-community-2026.json`. Pode rodar quantas vezes precisar |
| 4 | `save.ts` | **escrita** | Grava uma linha por pessoa em `RestockWrapped` (`dateType = '2026'`). Só simula; grava com `--apply` |

Preço da época: o último preço confirmado até o momento da compra; para item sem preço anterior, o primeiro até 30 dias depois. Quem não comprou nada no ano não ganha Review do Restock nem entra nos percentis da comunidade (decidido em 02/12; o resumo da comunidade guarda quantas pessoas ficaram de fora). Mesmo com compras, a compra mais rápida, o item perdido e o melhor dia podem vir `null`: sem compra com horário confiável, sem item esgotado clicado ou sem dia com lucro.

Teste com 25 pessoas em 02/12: extração em 31 s (0,3 a 1,4 s por pessoa), 421 mil preços para 10 mil itens em 28 s, Review de ~2,3 KB por pessoa. O lote completo deve levar uns 20 min na etapa 1.

O lote antigo (`processMonth`, 2024/2025) buscava o histórico de preços com o `item_id` do Neopets no lugar do id interno, então o preço da época provavelmente veio errado ou vazio nessas edições.

**Script do capítulo 1 (04/12):** `scripts/review-2026-general/build.ts`, só leitura. Recalcula todos os números do capítulo 1 e grava `app/[locale]/review/general-2026.json`, que a página lê.

- `--until=AAAA-MM-DD` define o último dia NST que entra (padrão: 06/12); `--out` grava em outro lugar, para comparar.
- `--umami=<arquivo>` traz as buscas e os mais vistos: `{ "searches": N, "pages": [...] }`, com `pages` sendo a resposta do `/metrics/expanded` (acima, em O que falta). O script soma `/item/` e `/<idioma>/item/` e ordena por pageviews. Sem o arquivo, mantém os valores do JSON.
- Os leilões vendidos são lidos mês a mês (3 a 8 s por mês): o filtro de vendido depende de `otherInfo`, que não tem índice, e o ano numa consulta só passava do limite de 60 s.
- Rodada completa em 04/12, com dados até 13/11: cerca de 2 min 25 s. A consulta mais longa é a carga dos preços (34 a 41 s, uma consulta só).

**Páginas e imagens**

- Uma página de stories com o ano como parâmetro, no lugar de copiar o arquivo do ano anterior.
- As imagens continuam sendo geradas no navegador (`html-to-image`), sem rotas `next/og` em 2026.
- Todos os textos em `translation/en.json` e `translation/pt.json`, testados nos dois idiomas.
- Quem não comprou nada não vê o capítulo Restock, em vez de erro.

**Eventos no Umami**

| Evento | Quando dispara | Dados |
| --- | --- | --- |
| `review-slide` | Cada slide visto | capítulo, número do slide e total |
| `review-share` | Baixar, copiar ou compartilhar nativo (só quando a imagem saiu) | capítulo, ação, imagem (slide ou carta) e número do slide |
| `review-answer` | Resposta de uma pergunta do quiz | capítulo, pergunta e tipo escolhido |
| `review-trivia` | Resposta de uma pergunta bônus | capítulo, pergunta e se acertou |
| `review-result` | Slide de resultado visto | capítulo, tipo e, no capítulo 1, quantas respostas |


## Calendário

| Etapa | Período | Situação em 04/12 |
| --- | --- | --- |
| Decisões e protótipos | 02/11 a 13/11 | Feito |
| Correções e script em lote | 09/11 a 27/11 | Feito com atraso: correção em 25/11, script em 02/12 |
| Stories, imagens e i18n | 16/11 a 09/12 | Demo e página final prontas; faltam os ajustes de texto |
| Corte final dos dados | 06/12 (último dia que entra) | |
| Processamento em lote | 07/12 a 09/12 | Os dois scripts prontos para rodar |
| Testes em EN e PT com os dados finais | 09/12 a 12/12 | |
| **Lançamento** | **15/12** | |

O lançamento fica em 15/12, duas semanas antes das edições anteriores (28/12 e 30/12).

## Decisões

- [x] **Barreira de contribuição:** liberado para todos, sem fila nem contribuição.
- [x] **Link público:** não entra em 2026.
- [x] **Resumo da comunidade:** entrava em 2026; em 04/12 a página pública saiu do Review 2026. O `restock-community-2026.json` continua sendo gerado pelo lote, para conferência. O **selo para petpage** saiu em 25/11.
- [x] **Data de lançamento:** 15/12.
- [x] **Corte final (decidido em 18/11):** entram só os dados que chegaram até 06/12/2026. O script em lote pode rodar a partir de 07/12 e gera os dados finais dos dois capítulos.
- [x] **Onde guardar (decidido em 25/11):** uma linha por pessoa em `RestockWrapped` com `dateType = '2026'` e o JSON do Review em `sessionText`, sem migração. Os dados da comunidade (percentis, limites dos tipos, resumo, capítulo Geral) ficam num JSON versionado no repo.
- [x] **Slide da comunidade (decidido em 25/11):** o número grande e o texto usam a métrica em que a pessoa foi melhor (reação, horas ou lojas; empate nessa ordem), e a imagem do story usa a mesma. Se a melhor ficar abaixo de 50%, o slide mostra um texto neutro sem número grande e o story não mostra a linha (`getBestPercentile` em `mockData.ts`).
- [x] **Definições do capítulo Restock (decididas em 26/11):**
    - **Mapa de calor:** nível 0 = dia sem sessão; níveis 1 a 4 = quartis do lucro estimado do dia entre os dias com sessão da própria pessoa (dia com sessão e lucro zero ou negativo fica no 1). A maior sequência conta dias com sessão.
    - **Melhor dia:** o dia com maior lucro estimado em NP.
    - **O que escapou:** conta como perdido o item que a pessoa clicou e achou esgotado (`soldOut_timestamp`), e o item mais caro perdido usa o preço da época.
    - Lucro estimado = preço do itemdb na época da compra menos o valor pago; compras sem preço não contam.
- [x] **Textos em EN:** revisados em 26/11.
- [x] **Cálculo do tipo de restocker (decidido em 02/12):** percentil por critério, Fiel e Explorador comparados só com o mesmo quartil de sessões (seção Tipo de restocker).
- [x] **Quem não comprou nada (decidido em 02/12):** não vê o capítulo Restock e não entra nos percentis da comunidade.
- [x] **Nada escapou (decidido em 02/12):** quem não perdeu nenhum item vê o slide "O que escapou" com o texto "Nada escapou" e um 0 grande, em vez de pular o slide.
- [x] **Slides de resultado (decidido em 02/12):** nos dois capítulos, arte do tipo com altura fixa (208px no Restock, 145px no capítulo 1), o nome por cima, o texto e os percentis (Restock) ou as respostas por tipo (capítulo 1) no rodapé. O slide nunca encolhe nem muda de tamanho.
- [x] **Imagem para compartilhar (decidido em 02/12):** carta colecionável nos dois capítulos, escolhida entre as direções exploradas em `/demo/share`.
- [x] **Imagens dos tipos (escolhidas em 02/12):** lista na seção Status. Fiel à loja usa o lojista da loja principal.
- [x] **Investidor (decidido em 02/12):** o Especulador do quiz passou a se chamar Investidor (EN: Investor), com as mesmas respostas.
- [x] **Script em lote (decidido em 02/12):** fica no repo, em `scripts/restock-review-2026/`, com as saídas em `local-scripts/` (fora do git). Só o `save.ts --apply` escreve no banco, e quem roda é o Lucca.
- [x] **Números abreviados:** k, m, bi e tri em PT (984k, 1,1m, 28 bi) e k, m, b e t em EN, no lugar de "mil", "mi" e "bi" do formato compacto padrão.
- [x] **Slide de novatos (decidido em 04/12):** o slide "novatos mais vistos" saiu, porque repetia o de mais vistos (2 dos 5 itens eram os mesmos). A "maior queda entre dois preços seguidos" chegou a ser testada no lugar e também saiu, porque repetia o bônus de maior queda. O capítulo 1 ficou com 21 passos.
- [x] **Mais vistos por pageviews (decidido em 04/12):** o ranking usa pageviews do `/metrics/expanded` do Umami, e não visitantes.
- [x] **`fastest` e `bestDay` nulos (decidido em 04/12):** sem compra com horário confiável, o slide da compra mais rápida sai; sem dia com lucro, o mapa de calor fica sem o card e sem o destaque do melhor dia.
- [x] **Cálculo da inflação (decidido em 08/12):** para cada item, o primeiro preço do ano (jan–mar) contra o último (out até o corte de 06/12); quem não tem preço em uma das duas janelas fica de fora, inclusive os livros (acabou o caso especial do preço no corte). O slide mostra a mediana das variações, então cada item pesa igual, qualquer que seja o preço. O script também imprime média geométrica, média geométrica sem os 10% de cada ponta, média simples e variação do valor somado, para comparar.
- [x] **Trivia automática (decidido em 08/12):** as opções de maior alta e maior queda são os 4 itens que mais ganharam ou perderam NP no ano (mesma regra de preço da trivia, com pelo menos 5 atualizações), e a resposta certa é o primeiro. O `EDITORIAL` guarda só a ordem de exibição.
- [x] **Nomes nos rankings (decidido em 08/12):** cortados em 2 linhas (`lineClamp`).
- [x] **Trivia em NP (decidido em 08/12):** as opções e a resposta mostram o NP ganho ou perdido, não o %, porque a ordem é por NP (na queda, Tar Pit Stamp perdeu mais NP, mas Kreludan Engineering caiu mais em %).
- [x] **Slide da fronteira (decidido em 08/12):** novo slide logo depois da inflação (capítulo 1 com 22 passos). Buyable = abaixo de 1M NP. Conta os itens NP cujo primeiro preço do ano (jan–mar) e último (out–06/12) ficam em lados diferentes da zona de 950k–1,1M, que é ignorada porque os preços perto de 1M vão e voltam. Com os dados finais: 900 viraram buyable e 148 viraram unbuyable, de 39.681 itens. Os exemplos vêm dos maiores saltos com pelo menos 5 atualizações no ano, revisados à mão: o Esophagor Shield (um único preço em jan–mar e preços de 1 NP no fim) foi trocado pelo Baby Gelert Buttery Waffles (8,44m → 100), editado direto no `general-2026.json`. Rodar o `build.ts` de novo desfaz a troca.
- [x] **Gráfico da corrida dos livros (decidido em 08/12):** custo, dia a dia de 01/10 a 06/12, de comprar os livros da Book Award que valiam menos de 100k (2.664) e menos de 1M (3.123) em 01/10. A checklist inteira não aparece porque os livros de bilhões deixam a soma parada (~21 bi) e escondem a corrida. Pico dos livros abaixo de 100k: 33m → 220m em 16/11 → 150m em 06/12.
- [x] **Corrida dos livros em 15 dias (decidido em 08/12):** a contagem ("mais de X livros valiam 5× o preço de outubro") e os exemplos usam o preço do fim de 17/11, 15 dias depois da atualização, e não o de 06/12: 1.236 livros. Exemplos trocados por livros que valiam 100k+ em outubro: Elon Hughlis Autobiography (400k → 3,35m), Brain Tree Encyclopedia (320k → 2,05m) e Stardust Harvesting Guide (1,4m → 7,75m). A nota perdeu o "número final sai em…".
- [x] **Dados finais do capítulo 1 (08/12):** `general-2026.json` gerado com o corte de 06/12 e o export do Umami de 09/03 a 06/12 (NST): `metrics/expanded` de `/item/` (5.000 caminhos, o corte ficou em 169 visitantes) e 1.552.440 eventos `omni-search`. Mais vistos: Hungry Fungus, ARGH!!!! DONNA STAMP, Cool Negg, Spring Y28 Premium Goodie Bag e Drakaras Wand.
- [x] **Fim da `/demo` (decidido em 08/12):** os slides foram fechados e a `/demo` saiu, junto com as explorações de design (`/demo/button`, `/demo/result`, `/demo/share` e os `*Directions.tsx`, que seguem guardados no stash "restock-review-2026: WIP demos..."), o `ReviewHub`, o `MOCK_REVIEW`, os atalhos de debug e o aviso de demo do player. Os capítulos só existem na `/review`; para testar antes de 15/12, admin usa `?preview=live`.
- [x] **Textos de 08/12:** inflação com o título "Os preços caíram, os livros dispararam" (EN "Prices fell, books took off"); fronteira sem o parágrafo que explicava buyable/unbuyable, com "(< 1m)" e "(> 1m)" nos cards e o rodapé "Preços entre 950k e 1,1m NP não contam por serem muito instáveis".

Os protótipos e a demo já foram feitos (seção Status).

## Capítulos

Decidido em 18/11/2026.

| Capítulo | Quem vê | Conteúdo |
| --- | --- | --- |
| 1. Neopia em 2026 | Todo mundo, inclusive deslogados (que terminam com convite para fazer login) | Números do ano, rankings, inflação por categoria e quiz |
| 2. Restock | Quem tem `RestockSession` no ano e comprou pelo menos um item (desde 02/12) | Os 11 slides da etapa 1 |

O capítulo **Pessoal** foi descartado de vez, inclusive como encarte dentro do Geral. O itemdb não registra comportamento por pessoa (itens vistos, buscas), e o que existe por conta (listas, contribuição, data de criação) não sustenta slides interessantes. Se for preciso em 2027, o caminho é começar a registrar eventos por conta antes.

### Inflação por categoria

Consultas só de leitura em 18/11/2026. **Desde 08/12 o cálculo é outro** (seção Decisões): primeiro preço de jan–mar contra o último de out–06/12. Com os dados finais: Book Award +127% (típico) e −37,6% (1 mi+), Booktastic +1,5% e −66%, Gourmet +2,9% e −68,6%, Selos −32,3% e −50,1%, Quest Log −55,1% e −86,5%. A tabela abaixo é a de 18/11, com o cálculo antigo. As cestas são as checklists oficiais: Book Award (lista 664), Booktastic Book Award (663), Gourmet Food (72), listas com `official_tag` Stamps e Quest Log, só itens NP. O preço inicial é a mediana dos preços confirmados de dez/2025 a jan/2026, e o final é a mediana de set a nov/2026. Entram só itens que valiam a partir de 1.000 NP no início; abaixo disso o preço oscila entre 1 e 600 NP e distorce as porcentagens.

| Categoria | Item típico (mediana) | Itens de 1 mi NP+ | Custo da checklist completa |
| --- | --- | --- | --- |
| Book Award | +3,8% | −2,5% | −48,6% |
| Booktastic | −15,6% | −30,6% | −81,3% |
| Gourmet Food | −13,1% | −38,0% | −65,9% |
| Selos | −17,4% | −34,0% | −48,4% (28,8 bi → 14,6 bi NP) |
| Quest Log | −33,8% | −71,7% | −64,2% |

- **Itens caros caíram, baratos ficaram estáveis.** Na faixa de 1 a 10 mil NP a variação ficou entre −16% e +3%.
- **Quest log:** 516 prêmios de 100 mil NP ou mais perderam mais de 90% do valor, com picos em março (88), maio (86), julho (84) e setembro (87).
- **Corrida dos livros:** em 02/11/2026 o Neopets passou a dar mais prêmios pela leitura. Entre 06/11 e 13/11, mais de 900 livros passaram a valer mais de 5× o preço de outubro (Muffin Baking Book de 3,7 mil para 650 mil). O volume diário de atualizações de preço ficou normal, então não é erro de processamento. No lote, o preço final deve ser o de 06/12 (corte final), e não a mediana de set a nov.

### Leilões

Consultas de 18/11/2026, de 01/01 a 13/11. Contam como vendidos os leilões com comprador (`otherInfo` sem `nobody`) e com `Closed` ou `< 30 min`. O preço é o último lance que o itemdb viu, então para os leilões em `< 30 min` o valor é um piso.

| Dado | Valor |
| --- | --- |
| Leilões vistos (`RestockAuctionHistory`, `type = 'auction'`) | 984.168 |
| Leilões vendidos | 291.466, de 19.967 itens |
| NP movimentado nos vendidos | 9,12 trilhões |
| Mais NP movimentado | Seasonal Attack Pea (218,6 bi em 3.580 leilões), Coffee and Marshmallows (188,3 bi), Cool Negg (173,8 bi em 29.903 leilões) |
| Leilões no teto de 2.147.483.647 NP | 6: Mystery Island Kiko Stamp, Eraser of the Dark Faerie, Super Attack Pea (2), Fashionista Stamp, Commander Garoo Stamp |

### Álbum de selos e efeito quest log

- **Álbum:** é a lista oficial "All Collectibles" (9882), com 984 itens de todas as páginas. A conta usa o preço vigente em 01/01 (o último confirmado antes de 2026) e o preço atual, só para os 903 itens que tinham preço nas duas datas: de 51,4 bi para 28,0 bi NP (−45%). 7 itens não têm nenhum preço, entre eles o Fashionista Stamp, que foi vendido em leilão por 2,1 bi.
- **Quest log:** os pools de 2026 começaram em 05/01, 02/03, 04/05, 06/07 e 07/09, os mesmos meses dos picos de quedas. Para os 687 itens desses 5 pools (só listas "Pool", com `seriesStart`/`seriesEnd`), a mediana do preço nas últimas 3 semanas do pool, comparada com o mês anterior ao pool, caiu 98,6%. 547 itens perderam mais de 90%, e só 4 não caíram.

### Quiz

Para tirar ruído, o início é o maior dos 3 primeiros preços de dez a jan e o fim é o menor dos 3 últimos de set a nov (o contrário para quedas), com pelo menos 5 atualizações em 2026.

| Pergunta | Resposta | Alternativas |
| --- | --- | --- |
| Qual item mais ganhou NP? | Day and Night Collectable Scarab (20,6 mi → 135 mi) | Bank Manager Stamp, Wise Gnorbu Stamp, Toothygrin |
| Qual item mais perdeu NP? | The Darkest Faerie Stamp (600 mi → 3,35 mi) | Igneot Stamp, Jorett Stamp, Faerie Slingshot |

O Korbat Night Sky subiu mais (+155 mi), mas tem só 7 atualizações no ano. Vários preços de alta param logo abaixo de 999.999 NP, o teto da Shop Wizard, então o valor real pode ser maior.

As duas perguntas ficam no quiz de personalidade como **bônus**: mostram a resposta e a variação em % ("mais subiu de preço", +555% para o Day and Night Collectable Scarab), mas não contam para o resultado.

### Quiz de personalidade

Decidido em 18/11/2026; perguntas e dados dos tipos fechados em 20/11/2026 e já na demo. O capítulo Geral virou um quiz no estilo Buzzfeed: perguntas pessoais e meio bobinhas, e no fim a pessoa recebe um tipo de Neopiano. O tipo substitui o placar de acertos, e o story compartilhável passa a ser "Meu tipo de Neopiano em 2026".

**Como encaixa:** cada pergunta pessoal entra logo antes do slide de dados do mesmo tema. As perguntas de trivia sobre item mais visto, caixa mais aberta, leilões e Muffin Baking Book saíram; os dados delas continuam nos slides de ranking. Maior alta e maior queda ficaram como bônus, sem pontuação, com a chamada "Você sabe mesmo o que rolou em 2026?".

**Tipos**

São 4 tipos, e cada pergunta tem uma opção para cada tipo, então todos somam 7 pontos. Em 02/12 o Especulador passou a se chamar Investidor (EN: Investor), com as mesmas respostas. O Restocker saiu do capítulo Geral porque o capítulo 2 já revela o tipo de restocker. O Apostador do Caos foi trocado pela Fashionista.

| Tipo | Quem é |
| --- | --- |
| Investidor | Quer lucrar do jeito que a comunidade respeita: restock e vender os itens caros que encontra no cofre. Não é quem compra tudo o que está à venda para revender mais caro, o que a comunidade condena. |
| Colecionador | Quer completar a coleção: álbum de selos e checklists. |
| Fashionista | Itens NC como customização: deixar o pet bonito e estiloso. Styling Studio, Dyeworks, valor Lebron e histórico de trocas. |
| Neopiano Raiz | Gosta de jogar e se dedica, sem tryhardar: diários, quest log, banco rendendo juros. |

**Dado do ano de cada tipo**

Fechados em 20/11, com dados até 20/11 (consultas só de leitura). Nenhum repete o que já aparece nos stories. "Itens novos" segue a regra do "Descoberto em" da página do item (`mapFirstSeen` em `app/server/items/v2.ts`): `item_id` ≥ 85020, sem PB e `addedAt` no ano.

| Tipo | Dado |
| --- | --- |
| Investidor | O Love Bomb, que vale 290m NP, foi visto restocando 13 vezes pelo itemdb em 2026. Conta só o que usuários do itemdb viram; ele pode ter aparecido mais vezes. |
| Colecionador | 73 itens novos entraram no álbum de selos em 2026 (lista "All Collectibles"). |
| Fashionista | 4.365 itens NC novos em 2026, sendo 1.713 wearables e 2.048 Pet Styles. |
| Neopiano Raiz | 1.268 itens NP novos em 2026, sendo 828 r101 e 10 no trade. |

Também foram descartados: listas oficiais criadas no ano, avatares novos (a tabela do itemdb só tem avatares de itens) e livros novos.

**Perguntas** (na ordem em que aparecem; a opção de cada tipo entre colchetes)

1. **Você tem uma hora livre para jogar Neopets. O que faz?** (antes de "Neopia não parou")
    - Uma sessão de restock [Investidor]
    - Caça os itens que faltam para completar a sua coleção [Colecionador]
    - Confere os tópicos de troca NC nos fóruns [Fashionista]
    - Corre para fazer os diários [Raiz]
2. **Chegou uma proposta de troca para você. Você…** (antes dos NC mais trocados)
    - Confere no itemdb se o negócio vale a pena [Investidor]
    - Só aceita se vier aquele item que falta na coleção [Colecionador]
    - Confere o valor Lebron e o histórico de trocas antes de responder [Fashionista]
    - Aceita se for bom para os dois lados [Raiz]
3. **Seu item dos sonhos apareceu para negociar. Você…** (antes dos leilões)
    - Vê o que tem de valor no cofre para oferecer em troca [Investidor]
    - É a peça que falta para completar a sua coleção: é agora ou nunca [Colecionador]
    - Corre para a Trade List e torce para ter algo para trocar [Fashionista]
    - Já tem o NP guardado para oferecer em pure [Raiz]
4. **Você acabou de ganhar 100m NP. Você…** (antes da inflação)
    - Tenta descolar algo valioso nos leilões [Investidor]
    - Gasta tudo naquele selo que falta no álbum [Colecionador]
    - Compra um petpet caro que combine com o seu pet [Fashionista]
    - Bota no banco para render juros [Raiz]
5. **Como está o seu SDB?** (antes do álbum de selos)
    - Toda vez que você abre, acha algo que dá para vender bem [Investidor]
    - Selos guardados, porque ainda não teve coragem de colar [Colecionador]
    - Várias GBCs e itens esperando a troca certa [Fashionista]
    - Milhares de itens que você jura que vai organizar um dia [Raiz]
6. **A pool do quest log acabou de mudar. Você…** (antes do efeito quest log)
    - Corre para vender o que tem antes que desvalorize [Investidor]
    - Torce para vir um selo para a sua coleção nessa pool [Colecionador]
    - Torce para vir pincéis ou petpets que combinem com o seu pet [Fashionista]
    - Dá reroll no prêmio até vir algo valioso da nova pool para completar seu streak [Raiz]
7. **Os livros ganharam prêmios, troféus e avatares, e chegou a Pet Bookshelf. Você…** (antes da corrida dos livros)
    - Foi ver se tinha algum livro no cofre que agora vale uma fortuna [Investidor]
    - Foi atrás dos livros que faltavam na checklist do Book Award [Colecionador]
    - Foi direto personalizar a Pet Bookshelf [Fashionista]
    - Seu pet já tinha lido a maior parte, e os avatares vieram sem esforço [Raiz]

Na tela, a ordem das opções muda de pergunta para pergunta, e a resposta pode ser trocada até o fim.

**Regras**

- **Desempate:** vence o tipo escolhido na última pergunta respondida entre os empatados.
- **Pulou alguma pergunta:** resultado genérico ("Neopiano de 2026"), sem tipo, também no story.

**Ainda em revisão** (na demo como rascunho)

- Texto da abertura (placeholder: "Responda com sinceridade: no fim, a gente diz que tipo de Neopiano você foi").
- Descrição e piada de cada tipo, e o texto do resultado genérico.
- Símbolos dos tipos: Love Bomb, Oscar Stamp e Sunset Journal (itens novos em mais listas de pessoas diferentes) e Styling Studio Supplies, que não é novo.
- Nomes em EN: Investor, Collector, Fashionista, Old-School Neopian.

## Ampliação do escopo (análise de 13/11)

Atualizado em 13/11/2026. A ideia era que o Review 2026 também atendesse quem usa o itemdb sem o restock dashboard e quem visita deslogado, com estatísticas e curiosidades sobre itens, preços e listas. As decisões estão na seção Capítulos; a análise abaixo fica como registro.

### Públicos

Consultas de leitura no banco de 01/01 a 13/11/2026; Umami de 09/03 a 12/11/2026.

| Grupo | Pessoas em 2026 |
| --- | --- |
| Contas que fizeram login | 4.566 (de 6.425 no total; 2.680 contas criadas em 2026) |
| Usaram o restock (`RestockSession`) | 1.024 |
| Fizeram algo fora do restock | 2.396 |
| ↳ sem nenhuma sessão de restock | **1.812** |
| ↳ com restock também | 584 |
| Fizeram login e não deixaram nenhum rastro no banco | **1.754** |
| Visitantes no Umami | ~770 mil (8,4 milhões de pageviews) |

"Algo fora do restock" é: criou lista, adicionou item a lista (listas não oficiais), enviou `Feedbacks` (inclui `tradePrice`), votou em `FeedbackVotes` ou reportou `NCTrade`.

Com isso, o Review pessoal passa de cerca de 1.000 para cerca de 2.800 contas. As 1.754 contas sem rastro e o público deslogado só podem receber a parte da comunidade.

Distinct users por fonte em 2026: listas criadas 1.761, itens adicionados a listas 1.862, `Feedbacks` 558, `FeedbackVotes` 456, `NCTrade` 272, `apiKeys` usadas 43, `DataCollecting` 18. Por tipo de `Feedbacks`: `tradePrice` 72.499 envios de 468 pessoas; `priceReport` 488 de 131 pessoas (+255 anônimos). Contas novas por mês: entre 187 (fev) e 328 (jul).

### Ideias para logados sem restock

**Listas**
- Listas criadas, itens adicionados, quantos vieram de importação e a maior lista.
- "Sua coleção valorizou X%": preço do item quando entrou na lista (`ListItems.addedAt` × histórico de `ItemPrices`) comparado com o preço atual. Também o item que mais valorizou e o que mais caiu.
- Valor total em NP das listas e o item mais caro que a pessoa tem ou procura.
- "Seu item mais raro": o item da lista que aparece em menos listas de outras pessoas. O contrário também: "você e outras 57 pessoas procuram o Coltzan Stamp".
- Progresso nas listas oficiais (checklists). Combina com o álbum de selos: os itens mais adicionados a listas em 2026 são quase todos selos.

**Contribuição**
- Lotes de trade precificados, votos, price reports e NC trades reportados.
- Posição em relação à comunidade ("entre os 5% que mais ajudaram a precificar").

**Conta**
- "Membro desde"; para contas criadas em 2026, "seu primeiro ano".

### Ideias para a comunidade (logados e deslogados)

Números de 2026 até 13/11:

| Dado | Valor |
| --- | --- |
| Atualizações de preço (`ItemPrices`) | 1.097.824, em 47.061 itens |
| Lotes de trade vistos (`Trades`) | 1.693.282 |
| Registros de restock / leilão (`RestockAuctionHistory`) | 25.677.167 / 984.366 |
| Aberturas reportadas (`OpenableItems`, opening_id distintos) | 205.011 |
| NC trades reportados | 4.392 |
| Listas criadas / itens adicionados a listas | 10.436 (6.267 dinâmicas) / 4.907.089 (1.648.484 importados, 73.042 itens distintos) |
| Buscas (`omni-search` no Umami) | 1.339.883 |

Rankings que já saem dos dados:

- Aberturas mais reportadas: Faerie Donation Capsule (10.622), 26th Anniversary Kougra Black Friday GBMC (5.420), NC Mall 19th Sleepover Birthday Mystery Capsule (4.192), Doctors Bag (3.850), Retired GBMC 2026 Mystery Capsule (3.826).
- NC mais trocados: 26th Anniversary Kougra Black Friday GBMC (382), Styling Studio Supplies (297), Styling Studio Prismatic Brush (204), Dyeworks Hue Brew Potion (146), Deluxe Styling Studio Supplies (128).
- Itens em mais listas de pessoas diferentes (sem importados e sem dinâmicas): ARGH!!!! DONNA STAMP (59), Coltzan Stamp (57), Midnight Jelly World Stamp (57), Queen Fyora Stamp (57), Commander Garoo Stamp (56).
- Páginas de item mais vistas (o Umami registra quase tudo em `/item/` sem prefixo de idioma; `/pt/item/` tem 1 visita, então não falta somar nada): Hungry Fungus (6.798), ARGH!!!! DONNA STAMP (5.686), Cool Negg (4.635), Drakaras Wand (4.119), Corrupted Staff of the Void (3.472).
- Preço mais volátil (mais atualizações no ano): Petpets Stamp (86), Festival Negg Collectable Charm (82), Bloody Ghost Toast (79), Mound of Rotten Fruit (79).

Outros formatos possíveis: item mais procurado (listas "seeking"), maiores altas e quedas de preço, dia de pico do site e um quiz para deslogados ("qual item ficou mais caro em 2026?") que termina com o convite para fazer login.

### Limitações dos dados

- **Não há itens visitados por pessoa.** O Umami é anônimo e a propriedade `loggedIn` só existe desde 17/10. "Os itens que você mais viu" não dá para fazer.
- **O ranking ingênuo de altas tem ruído.** Comparando o primeiro preço de 2026 (mínimo 10 mil NP, só NP) com o atual, o topo seria Nimmo Genealogy (10,6 mil → 999.998 NP, 94×), e o Snorkle Jelly aparece em 300 milhões. Precisa de filtro (por exemplo, mínimo de atualizações no ano) ou de revisão manual antes de virar slide.
- **Itens novos de 2026 não são confiáveis.** `releaseDate` está vazio para 2026, e `Items.addedAt` em 2026 tem 4.250 itens NC, 1.278 NP e 49 PB. Não está verificado se são lançamentos do ano ou dados importados depois.
- **`ActionLogs` não serve para o Review.** É praticamente só de admins (12 usuários em 2026).
- **Review pessoal sem login conflita com a decisão "Link público: não entra em 2026".**
- As consultas que cruzam `ListItems` com `UserList` levaram cerca de 45 s, e a sobreposição de públicos cerca de 35 s. Cabem no script em lote, não numa requisição.

### Perguntas abertas

1. Um Review único que mostra só os slides para os quais a pessoa tem dados (restock, listas, contribuição, comunidade), ou Reviews separados por tipo de usuário?
2. As 1.754 contas sem rastro recebem só a parte da comunidade, ou o Review pessoal nem aparece para elas?
3. Aprofundar a "valorização da coleção" e o ranking de altas e quedas com filtro anti-ruído, que são as ideias que mais dependem de validar os dados.

### Consultas usadas

Todas só de leitura. Sobreposição de públicos:

```sql
WITH act AS (
  SELECT user_id FROM UserList WHERE createdAt >= '2026-01-01' AND official = 0
  UNION SELECT l.user_id FROM ListItems li JOIN UserList l ON l.internal_id = li.list_id
    WHERE li.addedAt >= '2026-01-01' AND l.official = 0
  UNION SELECT user_id FROM Feedbacks WHERE addedAt >= '2026-01-01' AND user_id IS NOT NULL
  UNION SELECT user_id FROM FeedbackVotes WHERE addedAt >= '2026-01-01' AND user_id IS NOT NULL
  UNION SELECT reporter_id FROM NCTrade WHERE addedAt >= '2026-01-01'
), rs AS (SELECT DISTINCT user_id FROM RestockSession WHERE startedAt >= '2026-01-01'),
lg AS (SELECT id user_id FROM User WHERE last_login >= '2026-01-01')
SELECT (SELECT COUNT(*) FROM lg) logged2026,
  (SELECT COUNT(*) FROM act) active_nonrestock_signal,
  (SELECT COUNT(*) FROM act WHERE user_id NOT IN (SELECT user_id FROM rs)) active_without_restock,
  (SELECT COUNT(*) FROM rs WHERE user_id IN (SELECT user_id FROM act)) restock_and_other,
  (SELECT COUNT(*) FROM lg WHERE user_id NOT IN (SELECT user_id FROM act)
    AND user_id NOT IN (SELECT user_id FROM rs)) login_only;
```

Ranking ingênuo de altas de preço (com o ruído descrito acima):

```sql
WITH f AS (
  SELECT p.item_iid, p.price first_price FROM ItemPrices p
  JOIN (SELECT item_iid, MIN(addedAt) a FROM ItemPrices
        WHERE addedAt >= '2026-01-01' AND manual_check IS NULL GROUP BY item_iid) m
    ON m.item_iid = p.item_iid AND m.a = p.addedAt
), l AS (SELECT item_iid, price last_price FROM ItemPrices WHERE isLatest = 1)
SELECT i.name, f.first_price, l.last_price, ROUND(l.last_price / f.first_price, 1) x
FROM f JOIN l ON l.item_iid = f.item_iid JOIN Items i ON i.internal_id = f.item_iid
WHERE f.first_price >= 10000 AND i.isNC = 0
ORDER BY l.last_price / f.first_price DESC LIMIT 10;
```
