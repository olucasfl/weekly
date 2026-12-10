# Weekly Web — Spec

Spec do frontend. Deploy independente do backend (Vercel) — este pacote só fala com a API via
`VITE_API_URL`. Para o domínio (modelo de dados, motor de recorrência), ver [`../CLAUDE.md`](../CLAUDE.md).

> Reescrito em 09/12/2026, ao fim da refatoração de [`../docs/refatoracao-2026.md`](../docs/refatoracao-2026.md).
> O desenho visual vive em [`../docs/guia-visual.md`](../docs/guia-visual.md) e é a fonte de verdade
> de tokens, componentes e movimento — **não duplique regra de design aqui**.

## 1. Stack

React 18 + TypeScript + Vite + React Router 6 + TanStack Query 5 + Zustand + Zod
+ `vite-plugin-pwa` (estratégia `injectManifest`, service worker próprio em `src/sw.ts`).

CSS é **puro, sem framework**. Cinco folhas em `src/styles/`, importadas em `index.css` nesta ordem:
`tokens.css` → `base.css` → `components.css` → `carryover.css` → `motion.css`.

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
                     # SplashScreen.tsx — a splash animada; o PNG do iOS
                     # (scripts/gen-assets.mjs) é o PRIMEIRO QUADRO dela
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

Navegação: **5 abas** — Semana, Agenda, Metas, Progresso, Perfil. No celular é `.bottom-nav` com um
botão central de criar; no PC, `.top-nav`.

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

### As duas splashes (dez/2026)

A spec dizia que o PNG do iOS é o primeiro quadro da `SplashScreen`. **Não
era.** Duas diferenças, e as duas visíveis:

1. A animada põe `/weekly-512.png` na placa do meio; o PNG desenhava um **anel**
   no mesmo lugar. É a peça que o olho procura.
2. A animada usava **sempre** o gradiente claro, e o PNG tem variante escura que
   o iOS escolhe pelo `prefers-color-scheme`. No escuro, o aparelho abria fundo
   e a tela clareava meio segundo depois.

Agora o ícone entra embutido em base64 no SVG, e a `SplashScreen` escolhe o
fundo pelo `prefers-color-scheme` — **não** pelo tema do app, porque é o
`prefers-color-scheme` que o `media` dos `<link>` usa.

As medidas do PNG foram **lidas do DOM** da animada a 393×852, e entram em px
de CSS vezes o `dpr`. Antes eram frações da largura, e os cartões saíam 159×44
onde os de verdade são 139×59. Mexeu numa medida? Meça de novo, não ajuste no
olho. O que não dá para igualar é a fonte: o `sharp` rasteriza com as do
sistema e DM Sans não está na máquina de build.

> Diferença medida entre o PNG e a animada, pixel a pixel: **12,6/255 no claro
> e 10,4/255 no escuro** (4,2% e 2,0% dos canais acima de 40). O que sobra é
> fonte, as partículas que piscam e a barrinha de progresso.
### Rolagem horizontal (dez/2026)

Um elemento 6px mais largo que a tela faz a **página inteira** rolar de lado:
o título sai pela esquerda, a barra de baixo desliza e os botões param de
responder onde aparecem. Dois casos, os dois encontrados por varredura:

- A fileira de ações do dia. **Só no dia de HOJE** ela tem três botões —
  "Criar", "Usar algo que já existe" e "Encerrar o dia" somam 467px, e num
  iPhone de 393 estouravam 74. Nos outros dias são dois e cabia; por isso
  passou despercebido. Agora a fileira quebra linha.
- `.seg` é `inline-flex`, que se dimensiona pelo conteúdo e **não respeita o
  pai sozinho**. Ganhou `max-width: 100%`, e abaixo de 360px as abas apertam
  o respiro lateral.

> A regra do `@media` tem de vir **depois** da regra base no arquivo: media
> query não soma especificidade, então `.seg-tab` escrito antes perdia a
> disputa para o `.seg-tab` escrito depois, e o ajuste simplesmente não valia.

> Para conferir: medir `scrollWidth - clientWidth` do `documentElement` em
> cada tela e largura, e culpar o elemento mais profundo cuja borda direita
> passa da viewport. Cobertura atual: 5 telas × 3 modos da semana × 320, 360,
> 393 e 430px.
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
