# Weekly Web — Spec

Spec do frontend. Deploy independente do backend (Vercel) — este pacote só fala com a API via
`VITE_API_URL`. Para o domínio (modelo de dados, motor de recorrência), ver [`../CLAUDE.md`](../CLAUDE.md).

> Reescrito em 09/12/2026, ao fim da refatoração de [`../docs/refatoracao-2026.md`](../docs/refatoracao-2026.md).
> O desenho visual vive em [`../docs/guia-visual.md`](../docs/guia-visual.md) e é a fonte de verdade
> de tokens, componentes e movimento — **não duplique regra de design aqui**.

## 1. Stack

React 18 + TypeScript + Vite + React Router 6 + TanStack Query 5 + Zustand + Zod
+ `vite-plugin-pwa` (estratégia `injectManifest`, service worker próprio em `src/sw.ts`).

CSS é **puro, sem framework**. Seis folhas em `src/styles/`, importadas em `index.css` nesta ordem:
`fonts.css` → `tokens.css` → `base.css` → `components.css` → `app.css` → `carryover.css`.
Não existe `motion.css` — o movimento mora junto do componente que se move.

| Comando (rodar dentro de `web/`) | Faz |
|---|---|
| `npm run dev` | dev server, :5173 |
| `npm run build` | `tsc -b && vite build` → `dist/` |
| `npm run preview` | serve o build local |
| `npm run lint` | ⚠️ **não funciona** — falta config do eslint (ver api/CLAUDE.md §1) |

`npm run build` roda `check:contrast` antes do `tsc`: se um par de cores dos tokens cair abaixo
do mínimo de contraste, o build falha ali, não na revisão.

Sem testes automatizados aqui — a rede de proteção do projeto está no `api/` (145 testes, cobrindo
datas, motor de recorrência, job de push, `.ics` e contrato das rotas).

## 2. Estrutura

```
src/
  App.tsx            # rotas (§3), ProtectedRoute, shell, PullToRefresh seletivo
  main.tsx           # bootstrap, registra o sw, atualização sem perder formulário
  sw.ts              # service worker (push com `url`, cache de API por host)
  store/             # auth.ts (zustand; clearSession limpa o cache do sw), theme.ts
  lib/
    api.ts           # client fetch único + fila offline de marcações
    outbox.ts        # a fila (P4): só marcações, dedupe por (item, dia)
    hooks.ts         # TODA query e mutação do app (§4)
    queryKeys.ts     # as chaves e os grupos de invalidação
    types.ts         # Occurrence, Item, Goal, Integration, ItemDraft…
    date.ts          # ISO local; nunca `toISOString()` para data do usuário
                     # nextOccurrenceISO(): a próxima vez que um item cai.
                     # Só ORDENA a Agenda — errar um caso de borda tira um
                     # cartão do lugar, não um dia do calendário
    swipe.ts         # gesto de arrastar cartão (M3)
    motion.ts        # tap(), keepFocusVisible()
    naturalInput.ts  # "academia seg e qua 7h" → rascunho de item
  components/        # AppNav, Sheet, ScopeDialog, Toast, WeekRing, ui.tsx, …
                     # Splash.tsx — a abertura. O PNG do iOS
                     # (scripts/gen-assets.mjs) é o PRIMEIRO QUADRO dela, e
                     # isso é medido, não pretendido (§6)
  features/<nome>/   # 1 pasta por tela
```

`features/`: `week`, `agenda`, `goals`, `progress`, `profile`, `items` (o formulário único),
`integrations`, `auth`, `study-timer`.

## 3. Rotas (`App.tsx`)

Rota é estado: a tela lê o dia, a semana e o mês da URL, não de `useState`. Voltar funciona,
recarregar não perde o lugar, e dá para mandar link de um dia.

| Path | Tela | Protegida |
|---|---|---|
| `/auth`, `/verificar-email`, `/verificar-troca-email`, `/esqueci-senha`, `/redefinir-senha` | fluxos de conta | não |
| `/` | WeekScreen (hoje) | sim |
| `/dia/:date` | WeekScreen num dia — **destino do clique na notificação** | sim |
| `/semana/:weekStart` | WeekScreen numa semana | sim |
| `/mes/:ym`, `/mes` | WeekScreen em visão de mês | sim |
| `/agenda` | AgendaScreen — rotinas **e** eventos, com busca e filtro | sim |
| `/rotinas`, `/eventos` | redirecionam para `/agenda` (links antigos) | sim |
| `/metas` | GoalsScreen | sim |
| `/progresso` | ProgressScreen (streak global, 8 semanas, por categoria, **por rotina**) | sim |
| `/perfil` | ProfileScreen (conta, tema, notificações, **Integrações**) | sim |
| `/agendas`, `/agendas/:id` | AgendasScreen, AgendaDetailScreen (Geral · Pessoas · Convite · Atividade) — abre pelo Perfil | sim |
| `/convite/:codigo` | InviteScreen (pública; código guardado em `localStorage` até o login) | não |
| `/novo` | WeekScreen com o formulário aberto | sim |
| `/foco`, `/foco/historico` | cronômetro de estudo (liberado por usuário) | sim |
| `*` | NotFoundScreen | — |

Na **Agenda**, o que já passou fica num grupo "Já passaram" no FIM, fechado por
padrão (abre sozinho se não houver nada à frente). A lista ordena pela próxima
vez que o item cai, e evento passado tem data no passado — sem o grupo ele ia
para o topo, acima do que ainda vai acontecer. Rotina nunca cai nesse grupo: a
próxima vez dela é sempre hoje ou depois.

A lista é uma **grade** (`.agenda-grid`), não uma coluna: duas por padrão,
uma abaixo de 380px, três a partir de 820 e quatro a partir de 1200. O
conteúdo de um cartão é curto — título, uma linha de quando, dois botões — e
em coluna única vinte e tantos itens viravam uma rolagem longa de faixas
quase vazias.

> Numa coluna estreita o cartão fica **abaixo dos 320px** da container query
> que revela `.item__actions`, e no PC elas sumiriam até passar o mouse. A
> grade as mantém à vista: editar e apagar é o que esta tela faz.

> Se um evento passado não aparece **nem no grupo**, ele não está sendo
> escondido: está com `deletedAt`. Até ago/2026 a tela de Eventos tinha um botão
> "Apagar todos" na seção Passados (`DELETE /tasks/scheduled/past`), que faz
> soft-delete em lote. O botão saiu na refatoração; a rota continua lá e hoje
> ninguém a chama.

A WeekScreen tem **três modos**, na mesma rota: Dia (lista), **Horários** e Mês.

**Horários** (`TimeGridView`) é uma grade de horas de verdade: régua à esquerda,
sete colunas, e cada item é um bloco posicionado e dimensionado pelo horário.
Cabe inteira em 375px — a semana toda sem rolar de lado. A régua cobre só as
horas que a semana usa, com piso de seis. O que chega sem hora (00:00 e sem fim:
feriado, data solta) vai para a faixa "dia" no topo, senão empilharia tudo na
meia-noite. Quem se sobrepõe divide a largura **por grupo que se toca**, e a
partir de três cascateia em vez de afinar — tira de 12px não se lê nem se toca.
O título corta em uma linha: para ler inteiro existem Dia e Agenda; o que só
esta tela dá é a FORMA da semana.

Até dez/2026 esta aba era sete colunas em `scroll-snap`, cada uma com os cartões
em ordem de hora — na prática a aba Dia com rolagem lateral, um dia e meio por
vez. O nome prometia hora e entregava coluna.

**Mês** (`MonthView`) pede o mês inteiro num request só (`/week?from=&to=`) e
desenha a grade com bolinhas por categoria — numa célula de 46px não cabe
título, e um resumo de três letras seria pior do que a cor. O nome aparece na
**lista do dia escolhido**, logo abaixo da grade (ao lado dela acima de 900px).

Duas coisas mudaram em dez/2026, e nenhuma era decoração. A view desenhava o
PRÓPRIO cabeçalho de mês com setas, logo abaixo do cabeçalho da tela: dois
títulos de mês empilhados, cada um com um par de setas. O de dentro saiu, e as
setas da tela passaram a andar de mês quando o modo é mês. E tocar num dia
LEVAVA para a aba Dia — a grade era um índice de saída, não uma agenda, e
metade da tela ficava vazia. Agora o toque seleciona, o dia abre embaixo, e ir
para o dia inteiro é um botão que diz isso.
`ProtectedRoute` manda para `/auth` com `state.from`, e volta para lá depois do login. Também
sincroniza o fuso do push (`PATCH /push/timezone`).

Navegação: **5 abas** — Semana, **Rotinas** (rota `/agenda`; antes "Agenda"), Metas, Progresso, Perfil. No celular é
`.bottom-nav` com um botão central de criar; no PC, `.top-nav`.

**Seletor de agenda** (`components/AgendaSwitcher`, estado em `store/agendaFilter.ts`): Todas · Pessoal · cada agenda
compartilhada, no topo de Semana, Rotinas e Metas. Sem agenda compartilhada mostra só o atalho "Agendas compartilhadas" (criar e convidar); o seletor completo vem com a primeira. **Nunca é
persistido** — o app sempre abre em "Todas" (exceto ao chegar por convite). O filtro entra nas chaves de
`qk.week/tasks/goals` e vira `?agenda=` na API. No formulário do item, "Em quais agendas" começa pelo filtro atual
(Todas → Pessoal); item é um só, editar vale em todas. O cartão mostra cor da agenda, "por fulano" e "feito por
fulano", e esconde lápis/caixa conforme `canEdit`/`canMark`.

### Troca de tela (dez/2026)

"Dá uma travada na tela e carrega o que tem." A causa não era o conteúdo
demorando: **cada tela desenha a própria `AppNav`**, e o `Suspense` trocava a
árvore inteira por `fallback={null}` — a barra de navegação SUMIA e voltava a
cada toque. A moldura do app piscava embaixo do dedo.

Três peças:

- **`ScreenFallback`** desenha a `AppNav` junto com o esqueleto, então a barra
  nunca sai do lugar. Espera **140ms** antes de aparecer: pedaço em cache
  resolve antes e nada pisca; pedaço lento mostra que o app está vivo.
- **Os FILHOS de `.shell__main`** entram em cascata, 45ms um depois do outro
  (`--dur-base` cada). Animar o `main` inteiro não resolvia: opacidade num
  retângulo de tela cheia é um clarão, não uma chegada — "as coisas não vêm
  aos poucos" foi essa queixa. A animação vai nos filhos, **nunca num
  ancestral da `.bottom-nav`**: um `transform` em ancestral vira bloco de
  contenção e a barra fixa pularia a cada troca. A `key` é a SEÇÃO — `/`,
  `/dia`, `/semana`, `/mes` e `/novo` contam como uma só, senão andar de dia
  remontaria a WeekScreen e refaria os pedidos.

> **Movimento reduzido não é "nada acontece".** A regra era `animation:
> none`, e quem liga Reduzir Movimento no iPhone ficava sem transição
> nenhuma — o app parecia quebrado, não calmo. A preferência é contra
> DESLOCAMENTO: agora some o translate e o escalonamento, e fica o fundido.
- **`.nav-ind`**, uma pílula única que anda entre as abas (antes cada aba
  acendia a sua, e a cor trocava de lugar sem percorrer o caminho).

> A pílula aplica a posição final **de imediato** e anima o trajeto com
> `el.animate()`. A primeira versão fazia o contrário — punha na posição antiga
> e agendava a nova para o quadro seguinte — e esse segundo passo se perdia na
> remontagem: a pílula ficava **uma aba atrás**, apontando de onde a pessoa
> tinha saído. Do jeito atual, se a animação não rodar, o pior caso é não ter o
> gesto. A posição anterior vive num `Record` fora do componente, porque a
> barra remonta a cada navegação e precisa saber de onde veio.

> **E o trajeto guarda a HORA em que começou.** Só a caixa não bastava: o
> primeiro elemento a montar (o da `ScreenFallback`) consumia a animação e era
> descartado meio quadro depois; o que ficava na tela via `antes === alvo` e
> nascia parado no destino. Medido: zero animações 40ms após o toque. Agora
> quem monta depois recomeça a mesma animação e adianta para onde ela ia
> (`currentTime`). A pílula também **desliga o fundido** quando há trajeto:
> nascendo em `opacity: 0` com 160ms de transição, ela atravessava a barra
> pálida e parecia aparecer no lugar novo em vez de ir até lá.

## 4. Estado e dados

- **Client-side**: `store/auth.ts` (persistido) e `store/theme.ts`.
- **Server-side**: TanStack Query. **Toda** query e mutação mora em `lib/hooks.ts` — nenhuma tela
  chama `useQuery` com chave escrita à mão. As chaves vêm de `lib/queryKeys.ts`, e a invalidação
  sempre de um grupo (`invalidationGroups.itemChanged()`, `…categoryChanged()`,
  `…integrationChanged()`), nunca de um `invalidateQueries` solto.
- **Formulários**: um só — `features/items/ItemForm.tsx`, para rotina e evento, criar e editar.
  Campo a mais aparece conforme a escolha de recorrência; o resto fica fora do caminho.
  `parseNaturalInput` preenche os campos visíveis a partir de uma frase.

### O formulário, dez/2026: blocos em vez de texto solto

"O quando e termina em não têm blocos, estão soltos" — e estavam. Três coisas somadas:

**1. O campo tinha a cor da folha.** `.sheet` é `--surface` e `.input` também era: o que separava
um do outro era uma linha de 1px em `--line`. No escuro, num celular, ela não se vê. Dentro de
folha o campo passou a ser `--surface-2` com `--line-strong`
([guia §6.2](../docs/guia-visual.md#62-campo)) — é só isso que faz o formulário inteiro virar uma
pilha de blocos.

**2. Data e hora no iOS não eram campo nenhum — e não adianta consertar o nativo.** A primeira
tentativa foi vestir o `<input type="date">`: `appearance: none`, `text-align` no
`::-webkit-date-and-time-value`, `min-height` para ele não colapsar, `display: flex` atrás de um
`@supports` para não estragar o Chrome. No Chrome ficou perfeito; no iPhone **continuou
centralizado e sem caixa**. O shadow DOM do WebKit não é contrato.

Então a caixa passou a ser nossa (`.dt`) e, no iOS, o controle nativo fica por cima, `opacity: 0`,
só como alvo de toque que abre o seletor do sistema. O valor, a altura, o ícone e o estado vazio
são desenhados por nós — e de quebra a data sai no formato do resto do app (`19/06/2026`, não
"19 de jun. de 2026"). O detalhe está no [guia §6.2](../docs/guia-visual.md#62-campo).

> `DataHora`, em `ItemForm.tsx`, é esse componente. O `×` nos campos opcionais preenchidos não é
> enfeite: o seletor do iOS não tem "apagar" e não há teclado, então sem ele uma data de término
> posta por engano era definitiva.

**3. A folha rolava de lado.** Campo de data tem largura intrínseca grande, e célula de grade vem
com `min-width: auto`: a coluna era empurrada para fora. As sete pílulas de dia, com o padding
normal, somavam mais que a largura de um iPhone pelo mesmo motivo. As duas causas foram
corrigidas — `minmax(0, 1fr)` nas colunas, `min-width: 0` no `.field`, pílulas que encolhem, e no
iOS o input de data sai do fluxo —, e **`html { overflow-x: clip }`** é a rede que torna o defeito
impossível de voltar ([guia §8.4](../docs/guia-visual.md#84-toque)). `clip` e não `hidden`:
`hidden` ainda é um container rolável, só sem barra, e no iOS o dedo continua arrastando.

> O que NÃO foi feito: caixa com borda em volta de cada seção. A folha já é uma moldura, e
> empilhar molduras foi o que se rejeitou quando os blocos nasceram. A divisão entre seções é uma
> linha (`--line-strong`, não `--line`, pelo motivo do item 1) e uma sobrancelha.


## 5. `lib/api.ts` — client HTTP

Único ponto de chamada à API (`fetch` puro). Regras:
- injeta `Authorization: Bearer <token>`;
- em `401` fora de `/auth/*`, tenta `POST /auth/refresh` **uma vez em voo** (single-flight) e repete
  a requisição; falhando, chama `onUnauthorized` (logout);
- **offline**: `PUT /completions` vai para a fila de `lib/outbox.ts` e sobe quando a rede volta
  (`flushOutbox`, chamado pelo `OfflineBanner`). Qualquer outra mutação continua recusando — marcar
  é idempotente, criar não é;
- erros viram `Error(message)` com `.code` opcional, do corpo `{message, code}`.

## 6. PWA / Push

`injectManifest` sobre `src/sw.ts`. O cache de API casa por **host** (de `VITE_API_URL`), não por
string literal. A notificação traz `url` no payload e o clique abre `/dia/<data>` na aba já aberta,
em vez de sempre a raiz. Sair da conta apaga o cache `api-cache`.

### Troca de versão (`lib/updates.ts` + `UpdateBanner`)

**O app não atualizava.** `strategies: 'injectManifest'` faz o plugin gerar um
`registerSW.js` que só chama `register()` — não trata atualização, não manda
`SKIP_WAITING`, não chama `update()`. O `registerType: 'autoUpdate'` não muda
isso: com `injectManifest` o ciclo de vida é nosso. A versão nova instalava, ia
para `waiting` e ficava lá; `controllerchange` nunca disparava, e o
`reloadWhenIdle` que existia no `main.tsx` nunca rodava. Num app na tela
inicial, que não se fecha, isso é "nunca atualiza".

Agora: `injectRegister: null` (o registro é nosso), uma barra fixa avisa quando
há versão em espera, e o botão aplica — `caches.delete('api-cache')`,
`SKIP_WAITING`, recarrega na mesma URL. `localStorage` não é tocado, então
ninguém é deslogado. Procura versão nova ao voltar para a frente
(`visibilitychange`) e de hora em hora: um PWA instalado quase nunca faz um
load completo.

A barra fica em `z-index: 9999` e empurra o corpo pela própria altura. As duas
coisas foram defeitos encontrados no teste: a 60 ela empatava com o `.scrim` e
ficava visível e **não clicável** com uma folha aberta; sendo `fixed`, tampava o
título da tela.

> **A splash do iOS não está em cache nenhum que o app possa apagar.** O iOS
> guarda a imagem junto com o ícone, na instalação do atalho. Nem service
> worker nem `caches.delete()` a alcançam: só remover e adicionar de novo à tela
> inicial. O que esta mudança resolve é a versão nova CHEGAR ao aparelho.

#### Por que aparecia no site e não no app instalado

Três defeitos, os três medidos:

1. **`prontaPara` exigia `navigator.serviceWorker.controller`.** Ele é nulo
   também quando a PÁGINA não está sob controle do worker — recarga forçada,
   primeira navegação depois do registro, PWA recém-aberto. No teste de duas
   versões, a primeira carga deu `controla: false` com worker ativo. Agora o
   teste é `reg.waiting && reg.active`.
2. **`updatefound` só dispara quando um worker COMEÇA a instalar agora.** Se a
   versão nova instalou numa sessão anterior e ficou em `waiting`, nenhum
   evento cai mais. Uma aba de navegador fica aberta e pega o evento ao vivo;
   um PWA o sistema mata e reabre. Agora `avisar()` roda depois de cada
   `update()`, e o `waiting` que já existia ganha um `statechange`.
3. **Faltava `updateViaCache: 'none'`.** Sem isso, `Cache-Control` generoso na
   hospedagem faz `update()` reler a mesma cópia e concluir que nada mudou.

> Teste: build v1 → instala → **fecha a página** → build v2 → reabre. É o
> ciclo de um PWA, e era justamente o que não funcionava.

### A splash: uma só, e animada (dez/2026)

Quatro estados, nesta ordem, e vale guardar os quatro porque os erros do meio
foram meus:

1. **Duas aberturas.** A imagem que o iOS mostra ao tocar no atalho, e uma
   `SplashScreen` animada em React logo depois. Tentou-se igualá-las — mesmo
   gradiente, mesmo ícone, medidas lidas do DOM — e a emenda continuava
   aparecendo: o aparelho abre uma, fecha e abre outra.
2. **Uma só, parada.** Apaguei a animada. Sumiu a emenda e sumiu a vida:
   "ta correto mas ta sem animacao nenhuma".
3. **Uma só, com a marca já pronta e um rastro passando por cima.** Resolvia a
   emenda, mas a marca não CHEGAVA: ela já estava lá.
4. **Agora:** o PNG é a semana **por preencher** — os sete arcos no tom de
   vazio — e a animação preenche cinco deles, um de cada vez, antes de o nome
   entrar letra por letra.

A saída nunca foi escolher entre as duas telas: era fazer uma começar onde a
outra acaba. "Quadro 0" aqui é afirmação verificável — gradiente, aura, os sete
arcos da pista, raio, traço e centro (50% × 46vh) saem da mesma fórmula do
gerador. Medido contra o PNG de 393×852@3: **1,3/255 de diferença média no
claro e 1,9/255 no escuro**, pior pixel 55 e 27 (contra 192 e 217 quando o PNG
tinha a marca colorida: menos contraste na borda, menos resto de
antialiasing). A tentativa de igualar duas telas DIFERENTES tinha parado em
12,6 e 10,4.

> ### A regra desta tela: a animação só SOMA
>
> Nada que esteja no PNG pode sumir. Se um arco colorido estivesse na imagem,
> ele teria de ser apagado para poder se desenhar — e o que desaparece na
> emenda, aparece. É por isso que a imagem do sistema é a pista vazia: assim a
> cor é acréscimo puro, e a marca pode CHEGAR em vez de já estar pronta.
>
> O mesmo raciocínio matou o `ring--enter` antigo (os sete arcos entrando um a
> um, em `components.css`): ele animava os arcos que já existiam, em vez de
> acrescentar por cima.

A coreografia, ~2,3s:

| quando | o quê |
|---|---|
| 0 | a pista, idêntica à imagem do sistema |
| 120ms, de 110 em 110 | **cinco arcos se desenham** sobre ela — quatro cheios e o de hoje, em coral —, cada um crescendo do comprimento zero ao arco inteiro em 420ms |
| 120ms | um **brilho** nasce em zero atrás da marca, e a aura do PNG cresce 14% (clarear ela não daria: já está em opacidade 1) |
| ~900ms | o anel fecha e o **nome entra letra por letra**, 55ms entre cada, cada uma subindo 14px e saindo de um desfoque de 7px |
| +950ms do nome | **saída**: o conjunto cresce 4,5% e o fundo se apaga, abrindo para o app, que já está montado e carregado por baixo |

#### Quatro coisas que não são óbvias

**O tema vem de `prefers-color-scheme`, não de `data-theme`.** Quem escolhe a
imagem do sistema é a media query do `<link>`, que só conhece a preferência do
APARELHO. Se a pessoa forçou tema claro num iPhone no escuro, o iOS mostra a
splash escura — e o DOM tem de continuar escuro, ou a emenda volta. Quem
concilia é o fundido de saída, que é o que o próprio iOS faria.

**O nome espera a fonte, e a saída espera o nome.** `@fontsource` serve com
`font-display: swap`: se a Space Grotesk chegar depois do nome aparecer, o
glifo troca na cara da pessoa — aconteceu no primeiro teste. Então o nome só
abre com a fonte pronta (a busca começa na montagem; teto de 1300ms;
estourando, ele FICA na fonte de sistema, via `.splash--sem-fonte`, porque
fonte errada por um segundo é menos pior que troca no meio da animação). E os
tempos de saída contam **a partir do nome ter aberto**, não do começo: com
relógio fixo, numa rede ruim a splash começaria a sair antes de o nome
terminar de entrar.

**Cada arco tem DUAS animações, não uma com quadro no meio.** `splash-arco`
cresce o `stroke-dasharray` e `splash-arco-op` sobe a opacidade em 170ms. A
opacidade é necessária porque, com `stroke-linecap: round`, um traço de
comprimento zero ainda pinta um PONTO — ele apareceria sozinho antes do arco.
E separar é necessário porque um quadro intermediário em `splash-arco`
partiria a curva de desaceleração em dois trechos. `animation-delay` com um
valor só vale para as duas, então o atraso continua vindo de um lugar só.

**O `index.html` pinta o fundo antes de tudo.** O iOS retira a imagem de
abertura quando a página carrega; daí até o React montar, o que se via era a
cor chapada do tema. Um script inline põe o gradiente da splash em
`documentElement` (no `body` não serve: o fundo dele só cobre a caixa do body,
que nesse instante tem altura zero), e a splash apaga ao sair.

> **Movimento reduzido precisa de `!important`, e de cuidado redobrado aqui.**
> `base.css` zera toda duração em 1ms, o que está certo para o app inteiro e
> errado nesta tela: ela sairia num corte seco, piscando a marca para o app. A
> preferência é contra DESLOCAMENTO, não contra fundido.
>
> E repare no que NÃO leva `animation: none`: **os arcos coloridos**. Sem
> animação nenhuma eles ficariam no quadro 0 — invisíveis — e o anel nunca
> ganharia cor. Eles trocam de animação (aparecem juntos, em 300ms, sem se
> desenhar e sem escalonamento), não perdem a delas. Conferido: com
> movimento reduzido, os cinco ficam em opacidade 1 e comprimento 24,65.

> **Mudar o desenho é mudar os dois arquivos.** Geometria e cores vivem em
> `scripts/gen-assets.mjs` (o PNG), em `.splash` de `styles/app.css` (o DOM) e
> no fundo inline do `index.html`. Mexer num lado só não quebra build nenhum —
> o defeito aparece no telefone de quem abre o app.

> **Esta mudança EXIGE remover e adicionar de novo à tela inicial.** O PNG
> mudou (de `d9e692e1` para `06dacfd2`), e a `apple-touch-startup-image` não
> está em cache que o app alcance: o iOS a guarda junto com o atalho, na
> instalação. Até a reinstalação, o aparelho mostra a imagem velha, com a
> marca colorida, e o DOM começa na pista vazia — a cor "escorre" e volta. O
> nome tem hash justamente para que a imagem nova tenha endereço novo.

### O rótulo da aba abre (dez/2026)

Era `display: none` → `display: inline`. `display` não transiciona: a palavra
pipocava e empurrava as vizinhas de uma vez. Agora é `max-width` de 0 a um
teto — é assim que se anima largura sem saber o valor final (`width: auto`
não transiciona, e `interpolate-size` ainda não existe no Safari).

Mas o CSS sozinho não bastava, **pelo mesmo motivo da pílula**: a barra
remonta, o rótulo nasce já aberto e não existe estado fechado pintado antes
para sair dele. Medido: 0 a 62px em um quadro. Então a abertura é animada à
mão em `AppNav`, adiantada para o mesmo ponto do trajeto da pílula.

> Dois detalhes que custaram caro:
>
> **Medir com `scrollWidth`, não com a caixa.** A caixa do rótulo é o que a
> própria animação está encolhendo; medi-la no meio do caminho devolve ~0 e a
> animação seguinte vai de 0 a 0. `scrollWidth` é o conteúdo e ignora o
> `max-width`.
>
> **A pílula anima DESLOCAMENTO, não posição** (`composite: 'add'`). Abrir o
> rótulo move as abas, então um `x` absoluto medido no clique vira mentira: a
> pílula ficava 47px fora por 150ms e só encaixava no fim. Somando, a base
> continua sendo atualizada pelo `ResizeObserver` e a animação só carrega um
> deslocamento que decai a zero. Sem suporte, cai no modo absoluto.
## 7. Convenções

- UI e rotas em pt-BR.
- Datas como `string` ISO (`YYYY-MM-DD`) ponta a ponta. `lib/date.ts` é o único lugar que converte;
  `new Date().toISOString()` é UTC e no Brasil vira amanhã depois das 21h.
- 1 arquivo por tela em `features/`, sem index barrel.
- Ícones: `lucide-react`.
- **Todo token de CSS usado tem de existir em `tokens.css`.** Em `color-mix()`, um token inexistente
  torna a declaração inválida e o navegador a descarta calado — já custou um mapa de calor em que
  dois dos três estados saíam transparentes.

## 8. Env vars (`web/.env`, ver `.env.example`)

`VITE_API_URL` — URL base da API publicada, sem barra final. Único acoplamento com o backend; o
service worker também deriva dela o host que ele põe em cache.

## 9. Deploy

Vercel (`vercel.json` reescreve tudo para `/index.html` — SPA). Build `npm run build`, output
`dist/`. Definir `VITE_API_URL` nas env vars do projeto.

As rotas são lazy (`React.lazy`), exceto a WeekScreen — ela é a `start_url` do PWA e o destino do
clique na notificação, então carregar sob demanda custaria um branco justo onde não pode haver.
