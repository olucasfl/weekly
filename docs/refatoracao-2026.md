# Weekly — Auditoria + Plano de Refatoração (dez/2026)

> **Status:** só pesquisa, diagnóstico e proposta. Nada de código de produção foi escrito nesta
> rodada. O **visual** foi decidido em 09/12/2026 — **Direção B, "Editorial"** — e vive em
> [`guia-visual.md`](guia-visual.md): temas claro e escuro, marca, ícones do PWA, componentes,
> motion, padrões de celular/PC/responsividade e checklist de aceite. Este documento é o "o quê e em
> que ordem"; o guia é o "como".
>
> **Base auditada:** branch `main` em `3775a40`, working tree limpo. `npm --prefix api run test` →
> 5/5 verdes. `tsc` em `api/` e `web/` → exit 0.
>
> **Como usar:** cada ideia tem um código (`N1`, `F3`, `I2`…). A **§5 é o plano definitivo** —
> reescrito em 09/12/2026 com as decisões já tomadas, dividido em etapas, e é por ele que a
> implementação segue. As §6 (ranking) e §7 (recusadas) são o menu original, mantido como
> histórico de por que cada coisa entrou ou saiu.

---

## 0. Restrição absoluta (lida primeiro)

Três coisas funcionam e **não podem regredir**:

| Intocável | Arquivo | Por que é frágil |
|---|---|---|
| Motor de recorrência | `shared/src/recurrence.ts` | Histórico de bugs (âncora quinzenal, anual rejeitada, mensal-por-dia-da-semana). Único guard-rail: `api/src/modules/week/week.service.test.ts` (5 testes) |
| Job de notificações | `api/src/jobs/notifications.ts` | 337 linhas com dedupe por minuto, agrupamento por fuso **por device**, skip de ocorrência apagada, contagem regressiva. Zero testes |
| Push / service worker | `web/src/sw.ts`, `api/src/modules/push/` | VAPID + `PushSubscription` + `PATCH /push/timezone`. Zero testes |

**Regra desta refatoração:** nenhuma proposta altera a assinatura nem a semântica de
`buildWeekOccurrences(tasks, weekStart, today)`. Tudo que precisar de mais poder (feriados, eventos
importados do Google) entra **como `TaskLike` adicional na entrada**, não como `if` novo dentro do
motor. Onde isso não for possível, está marcado com ⚠️ **RISCO MOTOR** e vem acompanhado de
"escrever teste antes".

Antes de qualquer onda: **ampliar `week.service.test.ts` de 5 para ~20 casos** (um por
`recurrenceType`, `extraDays`, `pausedUntil`, `deletedAt` antes/depois de hoje, multi-dia
atravessando a borda da semana, semana começando no domingo). Isso é a apólice de seguro de todo o
resto do plano. → ideia **T1**.

---

## 1. Auditoria: o que existe hoje

### 1.1 Spec vs realidade (drift)

A spec está desatualizada em pontos que importam para decidir a refatoração:

| `CLAUDE.md` diz | Realidade | Onde |
|---|---|---|
| Rota `/metas` → `GoalsScreen` | **Não existe.** Não há rota `/metas` nem `GoalsScreen`. Metas só existem como `WeekGoalsCard` embutido | `web/src/App.tsx:69-82`, `web/src/features/goals/GoalsCard.tsx:459` |
| Telas: week, tasks, events, goals, progress, profile, auth | Falta **`study-timer`** (2 rotas, 3 screens, 1 módulo API, 1 model Prisma, ~800 linhas) — não documentado em lugar nenhum | `web/src/features/study-timer/`, `api/src/modules/study-timer/`, `shared/src/studyTimer.ts` |
| `components/BottomNav` | É `components/AppNav.tsx` (bottom nav **e** sidebar no mesmo componente) | `web/src/components/AppNav.tsx` |
| `GET /week?weekStart=` | O parâmetro real é **`?start=`** | `api/src/modules/week/week.routes.ts:20` vs `api/CLAUDE.md:48` |
| `shared/` importado via alias `@shared/*` | O backend importa por **caminho relativo** (`../../../../shared/src/recurrence.js`); o alias existe mas não é usado em nenhum lado | `api/src/modules/week/week.service.ts:1`, `api/src/jobs/notifications.ts:4` |
| Formulários com react-hook-form + Zod | **Nenhum** modal usa react-hook-form. Tudo é `useState` + validação imperativa à mão. `zod` e `react-hook-form` estão em `dependencies` do `web/` sem uso real nos modais | `web/src/features/tasks/TasksScreen.tsx:327-377`, `web/src/features/events/EventsScreen.tsx:122-160` |
| Rotas `/goals` incluem `GET /summary` | Confirmado que existe, mas **nenhuma tela consome** | — |
| `shared/src/schemas.ts` tem os Zod schemas de input | **O arquivo não existe.** Só há `recurrence.ts` e `studyTimer.ts` | `shared/src/` |

→ ideia **D1** (atualizar as 3 specs no fim da refatoração, não antes).

### 1.2 Navegação: telas mal ligadas

```
AppNav (5 abas):  Semana · Rotinas · Eventos · Progresso · Perfil
Rotas reais (12): /auth /verificar-email /verificar-troca-email /esqueci-senha
                  /redefinir-senha / /rotinas /eventos /progresso /perfil
                  /foco /foco/historico
```

**Problemas concretos:**

1. **`/foco` é um buraco de navegação.** O cronômetro de estudos não está no `AppNav`
   (`web/src/components/AppNav.tsx:6-12`). O único caminho é Perfil → "Cronômetro de estudos"
   (`web/src/features/profile/ProfileScreen.tsx:417-428`), e só aparece se
   `profile.studyTimerEnabled`. Quem está em `/foco` não tem nav nenhuma para voltar — `App.tsx:54`
   marca `/foco` como `WIDE_SCREEN_PATHS` e a tela usa `app-shell--wide`. Para sair do cronômetro,
   botão de voltar do navegador.
2. **Metas não têm casa.** `WeekGoalsCard` aparece em dois lugares (`WeekScreen.tsx:377` e
   `ProgressScreen.tsx:123` — contagem relativa), colapsado por padrão
   (`GoalsCard.tsx:461 expanded=false`). Não há como ver histórico de metas de semanas passadas,
   nem listar todas as metas. O próprio código tem um comentário órfão falando de "a tela de Metas"
   que não existe (`api/src/modules/completions/completions.service.ts:12`).
3. **Sem rota catch-all.** `App.tsx:69-82` não tem `<Route path="*">`. Qualquer URL errada
   (`/metas`, que a spec anuncia!) renderiza o shell **em branco**, sem nav, sem erro.
4. **Login joga sempre em `/`.** `AuthScreen.tsx:91` faz `navigate('/')` fixo. Quem abre um link de
   notificação para um dia específico e está deslogado perde o destino. `ProtectedRoute`
   (`App.tsx:40`) redireciona com `<Navigate to="/auth" replace />` sem guardar `location`.
5. **Notificação sempre abre a raiz.** `sw.ts:66` faz `openWindow('/')` e o `focus()` do primeiro
   client não navega para nada. Tocar num lembrete de "Academia, quinta 7h" abre a semana atual no
   dia de hoje, não naquela ocorrência.
6. **`StudyTimerRoute` mostra tela branca enquanto carrega** (`App.tsx:50`: `if (isLoading) return
   null`), depois chuta para `/perfil` sem explicar nada.
7. **Nenhuma rota é deep-linkável.** Dia selecionado, modo de visualização (`list`/`grid`/`month`),
   semana, mês do `MonthView` — tudo é `useState` local + `localStorage`
   (`WeekScreen.tsx:48-50`, `MonthView.tsx:50`). Não existe `/semana/2026-12-14` nem `/dia/2026-12-11`.
   Isso bloqueia: compartilhar link, voltar do navegador fazer sentido, notificação levar ao dia certo,
   e refresh preservar onde você estava.

→ ideias **N1**…**N7**.

### 1.3 Criar / editar / apagar — a reclamação principal

**O `TaskModal` ("Nova rotina") é um paredão de formulário.** `TasksScreen.tsx:386-671`: numa única
coluna, sem abas nem etapas, todos de uma vez:

Título · Descrição · toggle Checklist (+ editor de etapas) · select Repetição · (sub-campos de
repetição: dia do mês / semana do mês + dia da semana / mês + dia) · grade Dias da semana · Início ·
Fim · grade de Categoria · toggle Lembrete (+ select de 9 opções) · toggle Evento importante (+ select
de 7) · toggle Ativo · toggle Pausar temporariamente (+ date picker).

São **até 15 campos e 5 toggles** para cadastrar "academia terça 7h". Num `.modal` com
`max-height: calc(100dvh - 80px)` e `align-items: center` (`web/src/index.css:455-468`), no celular
isso é uma caixa que rola internamente — e com o teclado virtual aberto o `100dvh` encolhe e o campo
focado vai para fora da vista (não há `scrollIntoView` em nenhum `onFocus`).

Outros problemas de fluxo, concretos:

| # | Problema | Onde |
|---|---|---|
| a | **Nenhum caminho rápido.** Nem título-e-salva, nem linguagem natural, nem template. Todo cadastro passa pelo formulário inteiro | `TasksScreen.tsx:386` |
| b | **Evento não aceita categoria.** O `EventModal` não tem campo de categoria, apesar de `Task.categoryId` existir e da Semana/TimeGrid já pintarem por `category?.color` | `EventsScreen.tsx:55-68` (FormData sem `categoryId`) vs `WeekScreen.tsx:442` |
| c | **Evento não aceita local, link nem recorrência**, nem "dia inteiro" (o campo `allDay` não existe no schema) | `api/prisma/schema.prisma:50-82` |
| d | **Não dá para criar evento no passado.** Validação dupla (front + back). Registrar algo que já aconteceu é impossível | `EventsScreen.tsx:130-135`, `api/src/modules/tasks/tasks.routes.ts:56-61` |
| e | **"O horário de início já passou"** bloqueia criar evento para hoje à tarde se já passou a hora. Motivo legítimo (lembrete), mas o bloqueio é total em vez de só desligar o lembrete | `EventsScreen.tsx:133-135` |
| f | **Criar rotina grava `date = hoje` sempre**, então ela nunca aparece em semanas anteriores. Criar "Academia segunda" numa quarta não mostra a segunda daquela semana | `TasksScreen.tsx:356-364` + `recurrence.ts:105` (`dateStr >= taskStartDate`) |
| g | **A âncora quinzenal é gravada em UTC.** `now.toISOString().slice(0,10)` — no Brasil (UTC−3), criar uma rotina quinzenal entre 21h e 23h59 grava a âncora **do dia seguinte**, podendo inverter a paridade da semana | `TasksScreen.tsx:340` |
| h | **Editar não é editar uma ocorrência.** O lápis na Semana abre o `TaskModal` da Task inteira. Não existe "mudar só esta terça" — só "remover só esse dia" (grava `skipped`) | `WeekScreen.tsx:268-275`, `586-592` |
| i | **Apagar rotina é sempre a partir de hoje.** `deletedAt = hoje` e pronto; sem "deste dia em diante", sem "apagar tudo incluindo histórico" | `api/src/modules/tasks/tasks.service.ts:133-139` |
| j | **Confirmação de apagar vira uma linha de 3 botões dentro da própria row**, com rótulos truncados em tela estreita (`flex: 1 1 160px` + 3 botões) | `WeekScreen.tsx:458-468`, `519-528` |
| k | **O modal de categoria apaga sem avisar o que acontece** com as rotinas que a usam (o schema faz `onDelete: SetNull`, elas perdem a cor silenciosamente) | `TasksScreen.tsx:138-149` |
| l | **Categoria só é gerenciável na aba Rotinas**, apesar de ser usada por eventos (via API) e metas | `TasksScreen.tsx:786-810` |
| m | **Nenhum formulário avisa que tem alteração não salva.** Clicar no overlay fecha e descarta | `TasksScreen.tsx:387`, `EventsScreen.tsx:163` |
| n | **Nenhuma mutação de criar/editar é otimista.** O modal fica com "Salvando…" e só fecha no 200 — no 3G isso são segundos de modal travado | `TasksScreen.tsx:307-314` |
| o | **O TimeGrid é só leitura.** `onToggle` é passado e **nunca usado** dentro de `TimeGridView`. Não dá para marcar, abrir, arrastar nem clicar num slot vazio para criar | `TimeGridView.tsx:31` (prop) — zero referências no corpo |
| p | **`filterCatId` é código morto.** `WeekScreen` passa `null` fixo para `TimeGridView` e `MonthView`; o filtro por categoria existe no código e não existe na UI | `WeekScreen.tsx:387`, `WeekScreen.tsx:396` |
| q | **Botões de editar/apagar são invisíveis no celular** — ver §1.7, é o achado mais grave de mobile |

→ ideias **F1**…**F12**.

### 1.4 `RECURRING` vs `SCHEDULED` espalhado em 3 telas — veredito

**Hoje:** uma linha de `Task` representa os dois. Mas a UI quebra isso em três lugares com três
modais e três caches:

| | Rotinas (`/rotinas`) | Eventos (`/eventos`) | Semana (`/`) |
|---|---|---|---|
| Endpoint | `/tasks?type=recurring` | `/tasks?type=scheduled` | `/week?start=` **+ os dois acima** |
| queryKey | `['tasks']` | `['events']` | `['tasks','recurring']` e `['tasks','scheduled']` |
| Modal | `TaskModal` (exportado de `TasksScreen`) | `EventModal` (exportado de `EventsScreen`) | importa os dois |
| Categoria | sim | **não** | mostra a cor |
| Busca | sim | sim | não |
| Checklist | sim | sim | sim |

**Duplicação medida:**

- `TaskModal` (`TasksScreen.tsx:274-672`, ~400 linhas) e `EventModal`
  (`EventsScreen.tsx:71-322`, ~250 linhas) compartilham: título, descrição, checklist, início/fim,
  lembrete+minutos, importante+countdown, confirmação de apagar, `modal-actions`. **~70% idêntico,
  0% compartilhado.**
- `todayISO()` reimplementado 4×: `TasksScreen.tsx:40`, `EventsScreen.tsx:50`, `web/src/lib/date.ts:2`
  (`localISO`), `ProgressScreen.tsx:21`.
- `fmtShort`/`fmtDDMM`/`formatShort` — a mesma função `dd/mm` em 3 arquivos
  (`WeekScreen.tsx:38`, `TasksScreen.tsx:45`, `EventsScreen.tsx:45`).
- `DAYS`/`DAY_ABBR`/`DAY_NAMES` — 4 arrays de dias da semana, dois com ordem diferente
  (`constants.ts:6` começa no domingo; `MonthView.tsx:8` começa na segunda; `TimeGridView.tsx:9`
  começa no domingo; `TasksScreen.tsx:38` começa no domingo).
- `REMINDER_OPTIONS` duplicado inline (`TasksScreen.tsx:567-577` e `EventsScreen.tsx:28-38`).

**Veredito: sim, deve ser um fluxo único — mas com uma ressalva.**

O que o usuário **cria** é a mesma coisa ("uma coisa que acontece em tal hora"); o que difere é só
**quando repete**. "Não repete" é um valor de `recurrenceType`, não um tipo de entidade. Então:

- ✅ **Unificar o formulário**: um `ItemForm` único onde "Repetição: Não repete / Semanal /
  Quinzenal / Mensal / Anual" é o primeiro campo depois do título, e **o resto do formulário se
  adapta**. Isso mata ~250 linhas duplicadas e resolve de graça: evento com categoria, evento
  recorrente, rotina com data fixa.
- ✅ **Unificar as listas** numa tela "Agenda"/"Meus itens" com filtro por tipo, categoria e
  status — em vez de duas abas que mostram metades arbitrárias da mesma tabela.
- ⚠️ **Não mexer no discriminador do banco.** `Task.type` continua `RECURRING | SCHEDULED` e
  `recurrence.ts:67` continua decidindo por ele. O formulário mapeia "Não repete" → `type:
  'SCHEDULED'` e qualquer outra opção → `type: 'RECURRING'`. Zero mudança no motor, zero migration.
  **Essa é a parte que torna a unificação segura.**
- ❌ **Não unificar a *visualização*.** "Eventos próximos" (lista cronológica infinita para frente)
  e "Rotinas" (catálogo agrupado por categoria) são leituras genuinamente diferentes e as duas são
  úteis. Devem ser **duas visões da mesma tela**, não duas telas.

→ ideias **U1**…**U4**.

### 1.5 Estado e cache: onde desatualiza

O `web/` não tem fábrica de query keys. Cada tela inventa a sua, e aí precisa invalidar a dos outros
à mão — cada comentário no código abaixo é a cicatriz de um bug já vivido.

**Bug confirmado nº 1 — editar evento em `/eventos` não atualiza a Semana.**
`EventsScreen.tsx:552` renderiza `<EventModal … />` **sem `onSaved`**. O `upsert.onSuccess` do
`EventModal` invalida `['events']` e `['tasks','scheduled']` (`EventsScreen.tsx:100-108`) mas
**não `['week']`** — isso só acontece no `del` (linha 116) ou via o `onSaved` que a Semana passa
(`WeekScreen.tsx:738-742`). Resultado: mudar o horário de um evento na aba Eventos deixa a aba
Semana com o horário velho até o `staleTime` global de 30s vencer sozinho
(`web/src/main.tsx:25`).

**Bug confirmado nº 2 — progresso de meta vai para a semana errada se a semana começa no domingo.**
`api/src/modules/completions/completions.service.ts:17` grava `GoalProgress.weekStart =
mondayOfDate(date)`, **sempre segunda**. Mas o front lê `/goals?weekStart=<weekStartOf()>` e
`weekStartOf()` devolve **domingo** se `localStorage.weekStartsSunday === '1'`
(`web/src/lib/date.ts:24-26`, `GoalsCard.tsx:466`). Com a preferência de domingo ligada, concluir
uma rotina de uma categoria com meta vinculada **não move a barra da meta** — o progresso existe no
banco sob outra chave.

**Bug confirmado nº 3 — `MonthView` ignora a preferência de início de semana.**
`MonthView.tsx:30` usa `mondayOf()` direto (não `weekStartOf()`) e `MonthView.tsx:8` rotula as
colunas `Seg…Dom`. Com a preferência de domingo, o mês fica desalinhado da lista e do TimeGrid.

**Duplicação de cache (custo, não bug):**

| Dados | Chaves diferentes | Efeito |
|---|---|---|
| `/tasks?type=recurring` | `['tasks']` (`TasksScreen.tsx:692`) e `['tasks','recurring']` (`WeekScreen.tsx:75`) | 2 entradas, 2 requests |
| `/tasks?type=scheduled` | `['events']` (`EventsScreen.tsx:335`) e `['tasks','scheduled']` (`WeekScreen.tsx:80`) | 2 entradas, 2 requests |

Ou seja: **abrir a Semana dispara 3 requests** (`/week`, `/tasks?recurring`, `/tasks?scheduled`) —
e os dois últimos existem só para o botão de lápis e para o "usar rotina existente". Nenhum dos dois
é necessário no primeiro paint.

**Outros:**
- `MonthView.tsx:56-62` dispara **5 a 6 requests `/week`** por mês navegado (um por semana). Não
  existe `GET /month`. E `isLoading = queries.some(...)` (linha 64) → **todas** as células brilham
  até a última semana responder.
- `MonthView` guarda `viewMonth` em estado interno (linha 50): navegar para março, trocar para lista
  e voltar para mês → volta para o mês de hoje.
- `WeekGoalsCard` faz `if (isLoading) return null` (`GoalsCard.tsx:484`) → o card aparece de repente
  e empurra o conteúdo (layout shift).
- `qc.invalidateQueries({ queryKey: ['week'] })` sem `weekStartISO` em alguns lugares
  (`TasksScreen.tsx:322`, `WeekScreen.tsx:731`) invalida **todas** as semanas em cache — inclui as
  5-6 que o `MonthView` carregou. Correto, mas caro.
- `/dashboard` é invalidado inteiro a cada check (`WeekScreen.tsx:141`), o que refaz as **8 queries
  de histórico** do `ProgressScreen` (`ProgressScreen.tsx:48-54`) se a tela estiver montada.

→ ideias **E1**…**E6**.

### 1.6 Datas e fuso: a classe de bug mais perigosa do projeto

A convenção "data é string ISO local" é boa, mas é violada em vários pontos com
`new Date().toISOString()`, que é **sempre UTC**:

| Local | Código | Consequência no Brasil (UTC−3) |
|---|---|---|
| `shared/src/recurrence.ts:56` | `today = new Date().toISOString().slice(0,10)` (default) | 21h–23h59 "hoje" já é amanhã → `notPaused` e os filtros de histórico deslocam 1 dia |
| `api/src/modules/week/week.service.ts:13` | `todayISO` | mesma coisa: o filtro de soft-delete (linha 54) solta a ocorrência 3h antes |
| `api/src/modules/tasks/tasks.service.ts:136,145` | `deletedAt = hoje` | apagar às 22h grava a data de amanhã → a ocorrência de hoje some |
| `api/src/modules/tasks/tasks.routes.ts:57` | validação de data passada | depois das 21h recusa evento para "amanhã de manhã" (que em UTC já é hoje) |
| `api/src/modules/week/week.routes.ts:8-13` | `currentWeekStartISO` em UTC | só afeta a chamada sem `?start=` |
| `web/src/features/tasks/TasksScreen.tsx:340` | `biweeklyAnchor` | âncora quinzenal com 1 dia de erro à noite |
| `web/src/features/tasks/TasksScreen.tsx:640` | `min` do date picker de pausa | depois das 21h o mínimo é amanhã |

⚠️ **E um limite estrutural do motor que precisa estar documentado:** `recurrence.ts` constrói
`new Date(dateStr + 'T00:00:00')` (meia-noite **local** do processo) e depois volta para string com
`.toISOString().slice(0,10)` (linhas 74, 102, 120, 132, 144, 166). Isso só é correto em fusos com
offset **≤ 0**. Rodando com `TZ` a leste de Greenwich (ex. `Europe/Lisbon` no verão, UTC+1) **toda
data volta deslocada um dia para trás** e o app inteiro erra. Hoje funciona porque o deploy roda em
UTC ou em `America/Sao_Paulo`. **Isso não é um bug a corrigir agora (mexeria no motor), é uma
restrição de deploy a registrar** em `api/CLAUDE.md`: `TZ` deve ser `UTC` ou um fuso das Américas.
→ ideias **T2**, **D1**.

### 1.7 Mobile / PWA: o que está errado hoje

**O achado mais grave.** `web/src/index.css:585-591`:

```css
.btn-skip { … opacity: 0; transition: opacity 0.15s, color 0.15s; }
.task-row:hover .btn-skip,
.task-row:active .btn-skip { opacity: 1; }
```

`.btn-skip` é a classe dos botões de **lápis (editar)** e **lixeira (remover do dia)** de toda row da
Semana (`WeekScreen.tsx:586-599`). No celular **não existe `:hover`**, então os dois botões são
**invisíveis** até o dedo estar pressionando a row — e nesse momento o dedo está em cima deles. A
funcionalidade que o usuário mais reclama (editar/apagar) é literalmente invisível no dispositivo
principal do app. Mesma coisa em `.tgrid-strip:hover` (linha 899) e `.tgrid-allday-band:hover`
(935). De ~25 regras `:hover` no arquivo, **só uma** está protegida por
`@media (hover: hover) and (pointer: fine)` (linha 257).

**Alvos de toque abaixo de 44px** (mínimo recomendado iOS/Android):

| Elemento | Tamanho | Linha |
|---|---|---|
| `.task-check` (marcar feito) | **22×22** | `index.css:263-264` |
| `.btn-skip` (editar/apagar) | **~25×25** (13px + 6px padding) | `index.css:585-586` |
| `.btn-bulk` (marcar/desmarcar todos) | **28×28** | `index.css:339-340` |
| `.btn-icon` (semana ‹ ›) | **34×34** | `index.css:352-353` |
| `.view-mode-btn` (lista/grade/mês) | ~30 (15px icon) | `index.css:800` |
| `.day-btn` (strip de dias) | 46 de largura, altura livre | `index.css:549-554` ✅ |

**Safe areas:** usadas em 5 lugares (`app-shell` padding-bottom, `.fab`, `.modal-overlay`,
`.bottom-nav` altura e padding). **Faltam:** `env(safe-area-inset-top)` em `.screen-header`
(`index.css:167-175`), que é `position: sticky; top: 0` — em iPhone com notch em standalone o
header encosta no notch; e `env(safe-area-inset-left/right)` em paisagem.

**Viewport hostil:** `web/index.html:5` tem `maximum-scale=1.0, user-scalable=no`. Isso bloqueia o
pinch-zoom (violação de acessibilidade) e é um *workaround* para o auto-zoom do iOS em input com
`font-size < 16px` — que é exatamente o caso aqui (`body { font-size: 15px }` +
`input { font: inherit }`, `index.css:107/116`). A correção certa é inputs de 16px e liberar o zoom.

**Manifest incompleto** (`web/vite.config.ts:26-48`):
- sem ícone `purpose: 'maskable'` → no Android o ícone fica num quadrado branco em vez de adaptativo;
- sem `shortcuts` → perde-se o long-press no ícone com "Nova rotina" / "Novo evento" / "Hoje";
- sem `screenshots` → o Chrome não oferece o prompt de instalação rico;
- sem `id`, `scope`, `display_override`, `orientation`, `lang`, `categories`;
- `theme_color: '#f8f2ff'` **fixo claro** → no modo escuro a barra de status fica clara (e
  `index.html:7` e `:9` idem: `apple-mobile-web-app-status-bar-style: default`).

**Service worker:**
- `sw.ts:15` casa o cache de API por `url.hostname.endsWith('.onrender.com')` — **hardcoded**. Se a
  API for para Railway ou Fly (as três opções estão na spec), o `NetworkFirst` para de valer
  silenciosamente e o app offline fica sem dados. Deveria vir de `VITE_API_URL`.
- Respostas autenticadas da API ficam 24h no Cache Storage (`sw.ts:21`); `queryClient.clear()` no
  logout (`main.tsx:36`) **não limpa** esse cache.
- Sem `navigateFallback` → abrir uma URL não precacheada offline dá erro do navegador em vez de
  app shell.
- Sem Background Sync: `api.ts:72-74` simplesmente **recusa** qualquer mutação offline com um erro.
  Num PWA de rotina, marcar "feito" sem sinal é o caso de uso óbvio e ele não funciona.
- `main.tsx:14-18`: `controllerchange` → `window.location.reload()` **duro**. Com
  `registerType: 'autoUpdate'`, um deploy no meio do preenchimento do `TaskModal` recarrega a página
  e perde tudo.

**Bundle:** `App.tsx:8-22` importa as 12 telas **eagerly**. Nenhum `React.lazy`, nenhum
`manualChunks`. `index.css` tem 1570 linhas e carrega inteiro (incluindo ~350 linhas só do
cronômetro de estudos, que a maioria das sessões nunca abre).

**Outros:** `PullToRefresh` envolve **todas** as rotas, inclusive `/auth` e o cronômetro
(`App.tsx:68`); `navigator.vibrate` é chamado sem checar permissão/preferência
(`WeekScreen.tsx:259`, `278`) — no iOS não faz nada, no Android ignora "reduzir movimento";
`onTouchEnd` com `preventDefault` + `onClick` no mesmo botão (`WeekScreen.tsx:478-479`) é um hack de
double-fire que pode disparar duas vezes em alguns navegadores.

→ ideias **M1**…**M12**, **P1**…**P6**.

### 1.8 Backend

| Achado | Onde | Severidade |
|---|---|---|
| **Uma query extra ao Postgres em toda request autenticada** — `findUserById` no `preHandler` global, só para preencher `request.user.email` | `api/src/app.ts:67` | perf (Render free + Neon: 50-150ms por request) |
| `/week` carrega **todas** as tasks do usuário (`includeDeleted: true`) em cada chamada de semana | `api/src/modules/week/week.routes.ts:26` | ok em 1 usuário, mas é o que torna `MonthView` caro (6× isso) |
| **Sem `GET /month`** nem `GET /week?from=&to=` → o mês é feito com 6 requests no cliente | `MonthView.tsx:56` | perf + UX |
| **Zod declarado mas rotas não tipadas** — `fastify-type-provider-zod` está registrado (`app.ts:25-27`) mas nenhuma rota usa `schema: { body, querystring, response }`; todas fazem `request.query as {...}` e `.parse()` manual | `tasks.routes.ts:43`, `week.routes.ts:20` | manutenção + sem docs automáticas |
| **Erros de validação Zod viram 400/404 genéricos** com `error.message` cru (um `ZodError` stringificado) | `tasks.routes.ts:65`, `:79` | UX de erro |
| **`PATCH /tasks/:id` com erro de validação devolve 404** ("não encontrada") em vez de 400 | `tasks.routes.ts:78-80` | confuso |
| `taskInputSchema` não valida formato de `date`/`startTime` (`z.string()` solto) nem a coerência (`recurrenceType: 'monthly_date'` sem `monthlyDay`) | `tasks.routes.ts:6-29` | dados inconsistentes possíveis |
| **Soft-delete sem índice** — `where: { deletedAt: null }` em toda listagem, sem índice em `deletedAt` | `schema.prisma:81` (só `@@index([userId, type])`) | perf |
| **Sem unicidade em `Category(userId, name)`** → dá para criar duas categorias "Trabalho" | `schema.prisma:38-48` | dados |
| `Goal.recurring` é devolvido pela API mas **não existe no schema** (derivado de `weekStart === null`) | `schema.prisma:137-149` vs `GoalsCard.tsx:16` | drift |
| `studyTimerEnabled` vem de **allowlist por env var**, não do banco | `api/src/lib/studyTimerAccess.ts`, `auth.routes.ts:92` | ok, mas indocumentado |
| `addExtraOccurrence` e `getExtraOccurrencesForUser` usam **SQL cru** (`$executeRaw`/`$queryRaw`) em vez do client Prisma, embora o model exista | `tasks.service.ts:164-176`, `187-195` | inconsistência |
| `notifications.ts` carrega **todas** as tasks de **todos** os usuários a cada minuto (`setInterval`) | `api/src/jobs/notifications.ts:123-134` | ok em 1 usuário; não escala. **Não mexer** |
| Nenhum teste fora de `week.service.test.ts` — auth, tasks, completions, goals, push: zero | — | risco |

→ ideias **B1**…**B8**.

---

## 2. Pesquisa de mercado: o que os melhores fazem

Fontes consultadas em §9. Separei por **mecanismo copiável**, não por app.

### 2.1 Criação rápida — a maior lacuna do Weekly

| App | Mecanismo | Vale para o Weekly? |
|---|---|---|
| **Fantastical** | Parser de linguagem natural é *o* produto: `"academia terça 7h toda semana"` monta recorrência + hora + título sem tocar num dropdown. É consensualmente o melhor da categoria por uma margem grande | **Sim, é a ideia nº 1.** Um parser pt-BR de ~200 linhas resolve 90% dos cadastros |
| **Cron / Notion Calendar** | Teclado primeiro: `C` cria, `T` vai para hoje, `1/2/3/7` troca dia/semana, `/` busca. Zero mouse | Sim, no desktop |
| **Amie** | Arrastar uma tarefa para o calendário vira bloco de tempo; criar clicando-e-arrastando no grid | Sim — e hoje o TimeGrid é só leitura |
| **Google Calendar** | "Quick add" + duplicar evento + "criar a partir deste" | Duplicar é barato e falta |
| **TickTick / Todoist** | Parser mais simples (`"todo dia às 7h"`, `#categoria`, `!importante`) + templates de rotina | Os prefixos `#`/`!` são triviais de somar ao parser |
| **Structured** | Criação em 2 toques: escolhe hora numa régua, digita o nome. Nada mais | É o modelo certo para o celular |

### 2.2 Time-blocking e visões

- **Linha do "agora"** no grid de hoje (todos têm; o Weekly **não tem** — `TimeGridView.tsx` não
  desenha indicador de hora atual).
- **Grade que esconde a madrugada**: Google/Fantastical colapsam as horas vazias. O Weekly renderiza
  00:00–23:00 fixo = 1536px (`TimeGridView.tsx:4-8`), então a tela abre sempre no meio do nada e
  precisa daquele `scrollTop` manual (linha 116).
- **Arrastar para mover / redimensionar para mudar duração** (Google, Amie, Cron). O Weekly não tem.
- **Visão de dia** com coluna única e horas largas no celular — o Weekly tem lista (ótima) e grade de
  7 colunas (apertada no celular), mas **não tem visão de 1 dia no grid**.
- **Sunsama / Akiflow:** o diferencial é o **ritual diário** — "planejar o dia" de manhã e
  "encerrar o dia" à noite, com o que não foi feito sendo re-oferecido para outro dia. O Weekly já
  tem notas do dia e progresso do dia; está a um passo disso.
- **Motion:** auto-agendamento por IA. Reviews mostram que é justamente o ponto mais controverso —
  quem testou costuma voltar para ferramentas onde *a pessoa* decide. **Não copiar.**

### 2.3 Hábitos / streaks

- **Habitica / Routinery / TickTick:** streak por hábito (não só global), heatmap anual estilo
  GitHub, "não quebre a corrente", e — o detalhe que importa — **streak tolerante** (1 falha não
  zera; "congelar" a sequência em dias de folga planejada).
- O Weekly tem `streak` **global de dias** (`ProgressScreen.tsx:51`), não por rotina. Streak por
  rotina é a feature de retenção mais barata que falta.

### 2.4 O que as pessoas reclamam (= oportunidade)

Do que consegui apurar (Trustpilot/blogs sobre Akiflow, Sunsama, Motion — não achei threads de
Reddit confiáveis na busca, então trate como indicativo):

| Reclamação recorrente | Oportunidade no Weekly |
|---|---|
| **Assinatura caríssima** para um app pessoal ($10-34/mês) | É o seu app. Custo zero é o diferencial |
| **Sync quebra / duplica eventos** entre Google e o app | Começar **read-only** e só depois two-way (§3.1) |
| **Automação por IA que você não controla** | Fazer parser determinístico, não agendador automático |
| **Lento para abrir / Electron pesado** | PWA de 1 usuário abre instantâneo se o bundle for splitado |
| **Recorrência fraca ou confusa** | Aqui o Weekly **já é melhor** que a maioria dos to-do apps (quinzenal com âncora, mensal por dia-da-semana, "última do mês"). Está escondido atrás de um `<select>` |
| **Não dá para marcar "pulei de propósito" vs "falhei"** | O Weekly **já tem** `skipped` no schema e não expõe a diferença na UI |
| **Mobile é cidadão de segunda classe** | É o caso de uso principal aqui |

**Conclusão de mercado:** o Weekly já tem o motor mais difícil (recorrência rica + push por fuso).
O que falta é **velocidade de entrada** (parser + atalhos), **densidade no desktop** e **interação no
grid**. Nada disso exige tocar no motor.

---

## 3. Integrações: viabilidade real

### 3.1 Google Calendar API

**Como funciona** (confirmado na doc oficial, §9): OAuth2 → `events.list` com `syncToken` para
sincronização incremental → `events.watch` cria um canal de push que manda um *sinal* (não o
payload) para um webhook HTTPS seu; a cada sinal você refaz o `events.list` incremental. Canais
**expiram** (fontes de terceiros citam ~30 dias, não confirmei na doc oficial) e **não renovam
sozinhos** — precisa de job de renovação. `syncToken` expirado devolve **410 Gone** e obriga um
full resync.

| Escopo | Esforço | O que ganha | O que quebra |
|---|---|---|---|
| **A) Read-only, 1 via** (Google → Weekly) | **M** (~2-3 dias) | Eventos do Google aparecem na Semana e no mês. Resolve "ver tudo num lugar" | Nada do Weekly. Eventos importados entram como `TaskLike` extra em `/week`, sem gravar nada no motor |
| **B) Two-way** | **G** (~1-2 semanas) | Criar no Weekly aparece no Google | **Muita coisa.** Mapear `recurrenceType` → `RRULE` é onde mora o perigo: `biweekly` com âncora, `monthly_week: -1` ("última"), `yearly`. Conflitos, deduplicação, loops de eco |
| **C) Push/webhook** | **M** sobre A ou B | Tempo real | Exige HTTPS público estável (ok: Render) + job de renovar canal. Em 1 usuário, **polling de 15min resolve igual** |

**Recomendação:**
- **Faça A (read-only)**, e só isso, na onda 3. Em um app de 1 usuário, 95% do valor de "integrar com
  o Google" é *ver* os compromissos do Google dentro do Weekly.
- **Não faça B agora.** Traduzir o motor de recorrência do Weekly para `RRULE` sem um mapeamento
  bidirecional testado é o jeito mais rápido de quebrar o único pedaço do projeto que você pediu
  para não perder. Se um dia for feito: só `type: SCHEDULED` (eventos pontuais) vai para o Google;
  rotinas ficam locais.
- **Não faça C.** Polling por `syncToken` a cada 15 min no mesmo `setInterval` que já existe em
  `notifications.ts` custa quase nada e elimina webhook, canal, renovação e segredo de verificação.
- Pré-requisito de schema: `Task.externalId`, `Task.externalSource` (`'google'|'manual'|'holiday'`),
  `Task.externalEtag`, `Task.readOnly` + um model `CalendarAccount` (tokens, `syncToken`). Migration
  aditiva, sem risco.
- ⚠️ Custo escondido: app Google OAuth com escopo `calendar.readonly` é escopo **sensível**. Para uso
  próprio dá para ficar em "Testing" com a sua conta como test user e nunca passar por verificação.
  **Isso precisa estar claro antes de começar** — se um dia quiser publicar, é verificação formal.

→ ideias **I1**, **I2**, **I9**.

### 3.2 "Agenda do celular": `.ics` / subscrição iCal — a opção barata

**Esta é a melhor relação valor/esforço de todas as integrações.**

| Direção | Mecanismo | Esforço | Resultado |
|---|---|---|---|
| **Weekly → celular** | `GET /calendar/<token>.ics` público-por-token, servindo as próximas ~12 semanas como `VEVENT`s. O usuário adiciona como "calendário por assinatura" no iOS/Android/Google | **P (~1 dia)** | As rotinas e eventos do Weekly aparecem no calendário nativo do celular, **sem OAuth, sem app Google, sem tokens de usuário** |
| **Celular → Weekly** | Importar um `.ics` exportado | **P** | Carga inicial única |

Detalhes que importam:
- Expandir cada ocorrência como `VEVENT` individual (gerado pelo `buildWeekOccurrences` que já
  existe, chamado semana a semana) é **muito mais seguro** do que emitir `RRULE` — reaproveita o
  motor em vez de reimplementá-lo. ✅ zero risco motor.
- iOS atualiza assinatura a cada ~1h (não configurável); Google Calendar demora até 24h. É
  read-only no celular. **Para "ver minha rotina no calendário do iPhone", é suficiente.**
- Segurança: URL com token longo e aleatório, revogável. Nada de dados sensíveis além dos títulos.
- **CalDAV** (iOS bidirecional, Nextcloud): exige implementar servidor CalDAV (WebDAV + `REPORT`
  + `CTag`/`ETag`) ou rodar um Radicale ao lado. **Esforço G, valor marginal sobre `.ics` para
  1 usuário. Não recomendo.** Google aliás descontinuou CalDAV por senha — Google só via API.

→ ideias **I3**, **I4**.

### 3.3 Feriados com tags

Três caminhos, em ordem de custo:

| Opção | Como | Esforço | Trade-off |
|---|---|---|---|
| **a) `date-holidays` (npm)** | Biblioteca local, offline, cobre BR com estados/municípios | **P** | Dependência nova (~1MB de dados), precisa atualizar a lib quando mudam as regras. **Sem rede = sem falha** |
| **b) BrasilAPI** `GET /api/feriados/v1/{ano}` | Grátis, sem key, feriados nacionais BR | **P** | É projeto comunitário **em beta** e a própria doc avisa que pode mudar ou sair do ar. Cachear o ano inteiro no banco mitiga |
| **c) Nager.Date / feriadosapi.com** | APIs de terceiros, uma delas com tier grátis e 60 req/min | **P** | Mesma dependência externa; a comercial cobre estaduais/municipais e FEBRABAN |
| **d) Calendário de feriados do Google** | Assinar `pt-br.brazilian#holiday@group.v.calendar.google.com` via GCal API | **M** | Só faz sentido se **I1** existir. Aí sai de graça |

**Recomendação:** **(a) `date-holidays`, com fallback para (b)**. Buscar uma vez por ano no boot,
materializar no banco como `Task` com `type: 'SCHEDULED'`, `externalSource: 'holiday'`,
`readOnly: true`, `reminder: false` e uma `Category` semeada **"Feriado"** (cor fixa). Assim:

- ✅ **zero mudança no motor** — feriado é só mais uma `Task` pontual que `recurrence.ts:67` já sabe
  expandir;
- ✅ a "tag" pedida é a `Category` que já existe (e isso **exige** resolver a falta de campo de
  categoria no formulário de evento, ideia **F2**);
- ✅ "carnaval/corpus christi são ponto facultativo" vira uma segunda categoria "Facultativo" com
  outra cor — a divergência que as fontes mostram deixa de ser problema porque você escolhe;
- ✅ como é `readOnly`, a UI esconde lápis/lixeira nessas rows;
- ⚠️ cuidado: não deixar feriado entrar na contagem de `/dashboard` (`percent`, `total`) nem no
  job de push. Filtrar por `externalSource` nos dois.

→ ideias **I5**, **I6**.

### 3.4 MCP

**O que agrega valor real:**

Um **servidor MCP do Weekly** (`mcp/` no monorepo, stdio, Node + o mesmo `shared/`) expondo ~6 tools
sobre a API que já existe:
`listar_semana(weekStart)`, `criar_item(...)`, `editar_item(id, ...)`, `marcar_feito(taskId, date)`,
`adicionar_dia_extra(taskId, date)`, `resumo_progresso(weekStart)`.

- **Esforço: P/M (~1-2 dias).** O SDK oficial é trivial; a API REST já está pronta e autenticada; é
  basicamente um adaptador fino com um token de serviço.
- **Valor real e específico para este projeto:** é o caminho mais curto para "criar rotina por
  linguagem natural" **sem escrever parser nenhum** — você fala com o Claude e ele chama
  `criar_item`. E mais: é a melhor ferramenta de **migração em massa** ("importa essas 30 rotinas da
  minha planilha") e de **inspeção** ("por que a rotina quinzenal não apareceu nesta semana?") sobre
  o motor que você não quer quebrar.
- ⚠️ **Mas não substitui o parser no app.** O MCP só funciona dentro do Claude, no desktop. No
  celular, às 7h, você quer digitar na caixinha do PWA. **Faça os dois, nessa ordem: parser
  primeiro (F1), MCP depois (I7).**

**O que é hype e eu não faria:**
- **Usar um MCP de calendário de terceiros** (`nspady/google-calendar-mcp`, `ni-c/caldav-mcp`)
  *como mecanismo de integração do app*. Eles servem para **você** conversar com seu Google
  Calendar no Claude — não dão ao Weekly acesso nenhum. Integração do app é §3.1/§3.2. (Como
  ferramenta pessoal paralela: ótimos, instale se quiser, custo zero, nada a ver com o repo.)
- Expor o MCP na internet / OAuth no MCP. Para 1 usuário em stdio local, é esforço sem retorno.
- "Agendamento automático por IA". Ver §2.2: o mercado mostra que é o que mais afasta usuário.

→ ideias **I7**, **I8**.

---

## 4. Mobile vs desktop: como estruturar dois designs

**Hoje existe um design: o mobile, esticado.** `web/src/index.css:133-137`:
`.app-shell { max-width: 480px; margin: 0 auto }`. A partir de 900px
(`index.css:150-158`) o bottom-nav vira sidebar fixa de `--sidebar-w` e a coluna de conteúdo
cresce para 900px / 1040px centralizada. Dois lugares usam grid de verdade no desktop
(`.progress-lower-grid`, `index.css:819`, e `.app-shell--wide` do cronômetro,
`index.css:1221-1223`). **Tudo o mais é a mesma coluna única.**

### A arquitetura proposta

**Um breakpoint semântico, não quatro numéricos.** Hoje há 6 valores diferentes espalhados (640,
900, 1024, 1280, 1440) sem significado nomeado. Proposta:

```
≤ 767   compact   celular                  1 coluna, bottom nav, bottom sheets, toque
768–1199 medium   tablet / janela estreita 1 coluna larga ou 2, sidebar em ícones
≥ 1200  expanded  desktop                  sidebar + grid multi-coluna, teclado
```

**Camadas de componente — a regra que decide onde cada coisa vive:**

```
features/<x>/
  use<X>.ts            lógica, queries, mutações  → 100% compartilhado (zero JSX)
  <X>.compact.tsx      layout mobile
  <X>.expanded.tsx     layout desktop
components/ui/         Button, Input, Sheet, Dialog, Row, Field  → compartilhado,
                       mas com variante por plataforma dentro (Sheet = bottom sheet no
                       compact, Dialog centrado no expanded)
```

Critério: **só duplica o componente quando a *estrutura de informação* muda** (1 coluna vs 3
colunas; sheet vs painel lateral; lista vs grade densa). Quando só mudam tamanhos e espaçamentos,
é CSS. Concretamente:

| Tela | Compartilhado (hook) | compact | expanded |
|---|---|---|---|
| Semana | `useWeek()` — ocorrências, toggle, skip, bulk | lista do dia + strip de 7 dias | **grid de 7 dias denso + painel lateral do dia selecionado**, lado a lado |
| Criar/editar | `useItemForm()` — estado, validação, submit | bottom sheet em **2 passos** (essencial → avançado) | dialog de 2 colunas, tudo visível, `⌘↵` salva |
| Agenda/listas | `useItems()` | lista + filtros em sheet | **tabela com colunas ordenáveis** + filtros na lateral |
| Mês | `useMonth()` | dots (como hoje) | **títulos dos eventos nas células**, não dots |
| Progresso | `useDashboard()` | cards empilhados | grid 3 colunas (já meio feito) |

**O que precisa existir no compact e não existe:**
- `.btn-skip` visível sem hover (**M1** — o bug do §1.7);
- alvos ≥44px (**M2**);
- **swipe na row**: esquerda = pular/remover, direita = marcar feito (**M3**) — substitui os dois
  botõezinhos de 25px;
- **bottom sheet de verdade**: `.modal-handle` já está no HTML e está `display: none`
  (`index.css:470`); o keyframe `slideUp` já existe (linha 480) e não é usado. Está a 10 linhas de
  CSS de ser um sheet arrastável (**M4**);
- `scrollIntoView` no `onFocus` dos campos + `interactive-widget=resizes-content` no viewport, para
  o teclado virtual não cobrir o campo (**M5**);
- `safe-area-inset-top` no `.screen-header` (**M6**);
- inputs 16px + liberar pinch-zoom (**M7**);
- visão de **1 dia** no grid (hoje só lista ou 7 colunas) (**M8**);
- `overscroll-behavior: contain` nas listas e no sheet, para o `PullToRefresh` não disparar no
  scroll interno (**M9**).

**O que precisa existir no expanded e não existe:**
- **atalhos de teclado** (`N`/`C` novo, `T` hoje, `←/→` semana, `D/S/M` visão, `/` busca, `Esc`
  fecha, `⌘↵` salva) (**M10**);
- **grid denso com painel lateral** em vez de coluna de 900px centralizada (**M11**);
- **arrastar/clicar no grid** para criar e mover (**F9**);
- `prefers-reduced-motion` já existe (`index.css:1566`) ✅.

→ ideias **M1**…**M12**.

---

## 5. Plano definitivo em etapas

> **Reescrito em 09/12/2026**, já filtrado pelas decisões abaixo. As §6/§7/§9 continuam sendo o
> *menu* completo (incluindo o que foi recusado); **esta seção é o que vai ser feito**.
>
> **R** = refatoração estrutural · **F** = feature nova · ⏳ = escopo ainda não decidido.

### 5.1 Decisões tomadas

**Fixadas por critério técnico** (não estão em votação):

| Decisão | Motivo |
|---|---|
| `shared/src/recurrence.ts` **não é editado** em nenhuma etapa | Único pedaço frágil e sem rede; tudo que precisa de mais poder entra como `TaskLike` na **entrada** do motor |
| `Task.type` continua `RECURRING \| SCHEDULED` no banco | A unificação é de UI. Zero migration, zero mudança no motor |
| Sem two-way sync, sem CalDAV, sem persistir ocorrências | Ver §7 |
| Etapa 0 vem antes de tudo | Rede de segurança; nada visual muda |

**Escolhidas pelo usuário:**

| # | Decisão | Resultado |
|---|---|---|
| 1 | Rotinas + Eventos | ✅ **Uma tela `/agenda` com duas visões** ("Próximos" cronológico · "Rotinas" por categoria). Substitui as duas abas. Nav: Semana · Agenda · Metas · Progresso · Perfil → **N5** |
| 2 | Fluxo de criação | ✅ **Formulário único em 2 níveis + parser de linguagem natural** → **U1 + U2 + F1** |
| 3 | Integrações | ✅ `.ics` por assinatura (**I3**) · Feriados BR com tag (**I5**) · Servidor MCP (**I7**) |
| 4 | Google Calendar read-only (**I1**) | ❌ **Fora desta rodada** (ver §5.7) |
| 5 | Escopo mobile × desktop | ⏳ **Pendente** — Etapa 3 tem três variantes em §5.5 |
| 6 | Widgets de tela de início | ✅ **Níveis 1 e 2** (§5.6.3) → **W1 + W2**. O app apenas **expõe os dados**, opt-in. Nível 3 (**W3**, widget nativo) ❌ recusado. **Regra: pegada zero no app** — §5.6.4 |
| 7 | Integrações, de modo geral | ✅ **Nenhuma liga sozinha**, nenhum endpoint existe antes do opt-in — §5.6.1 |
| 8 | Direção visual | ✅ **B — "Editorial"**: clara por padrão **+ tema escuro completo**, acento violeta, `Space Grotesk` display, anel de sete arcos servindo de marca **e** de medidor de progresso. Tudo em [`guia-visual.md`](guia-visual.md). A direção A ("Operador", escura e densa) ❌ recusada |

### 5.2 Etapa 0 — Rede de segurança · 1-2 dias

Pré-requisito de todas as outras. Nada visual muda.

| | Tipo | Ideia |
|---|---|---|
| 1 | R | **T1** Ampliar `week.service.test.ts` de 5 → ~20 casos (um por `recurrenceType`, `extraDays`, `pausedUntil`, `deletedAt` antes/depois de hoje, multi-dia na borda da semana, semana começando no domingo) |
| 2 | R | **T2** Centralizar "hoje" e "início da semana" em `shared/src/dates.ts`; trocar os 7 `toISOString()` da §1.6. **`recurrence.ts` fica byte-idêntico** — só passa a receber `today` sempre explícito |
| 3 | R | **E1** `web/src/lib/queryKeys.ts` — fábrica única. Mata `['tasks']`×`['tasks','recurring']` e `['events']`×`['tasks','scheduled']` |
| 4 | F | **E2** Os 3 bugs confirmados da §1.5: evento editado não atualiza a Semana · meta na semana errada com "domingo" ligado · `MonthView` ignorando a preferência |
| 5 | R | **T3** 3 specs de fumaça no Playwright (login → criar rotina → marcar feito). O `@playwright/test` já está instalado e sem specs |

**Risco:** baixo. ⚠️ **T2** passa perto do motor: a regra é *só* passar `today` de fora, nunca editar `recurrence.ts`.
**Feito quando:** ~20 testes verdes, uma só query key por recurso, os 3 bugs com teste que falha antes e passa depois.

### 5.3 Etapa 1 — Fluxo de criação · 4-6 dias

A reclamação principal. Depende da Etapa 0 (**E1**).

| | Tipo | Ideia |
|---|---|---|
| 1 | R | **U1** `ItemForm` único, substituindo `TaskModal` (~400 linhas) + `EventModal` (~250 linhas). "Repetição: Não repete / Semanal / Quinzenal / Mensal / Anual" é o **primeiro campo depois do título** e o resto do form se adapta. No submit: "Não repete" → `type: 'SCHEDULED'`, qualquer outra → `'RECURRING'` |
| 2 | R | **U2** Dois níveis: *Essencial* sempre visível (título · repetição · dia(s) · hora · categoria); *Mais opções* recolhido (descrição · checklist · lembrete · importante · pausar · ativo) |
| 3 | F | **F1** ⭐ **Parser pt-BR de linguagem natural** em `shared/` (~200 linhas, determinístico, com testes desde o primeiro commit). `"academia terça 7h toda semana"` → **preenche o formulário visível**, nunca salva direto |
| 4 | F | **F2** Campo de categoria no formulário de evento — **pré-requisito da Etapa 4 (I5)** |
| 5 | F | **F3** Duplicar item (1 clique, abre o form preenchido) |
| 6 | F | **F4** Permitir criar/registrar em data passada: remover as validações de `EventsScreen.tsx:130-135` e `tasks.routes.ts:56-61`, mantendo só "não agendar lembrete para o passado" |
| 7 | F | **F5** Avisar alteração não salva ao fechar o formulário |
| 8 | F | **F12** Corrigir `date = hoje` fixo ao criar rotina (`TasksScreen.tsx:356-364`) e a âncora quinzenal em UTC (`:340`) — este usa o `shared/src/dates.ts` da Etapa 0 |
| 9 | F | **F11** Diálogo de escopo ao editar, apagar ou mover uma ocorrência: *só este dia · deste dia em diante · todas*. Hoje apagar é **sempre** "de hoje em diante" (`tasks.service.ts:137`) e editar só oferece "só esse dia / rotina toda" (`WeekScreen.tsx:458-468`). **Obrigatório desde a Direção B** (guia §6.12) e **pré-requisito do F9** (Etapa 5) |

**Risco:** médio-baixo, concentrado em **F1** (parser de data em português erra silenciosamente). Mitigação: nunca salvar direto + testes unitários.
**Feito quando:** "academia terça 7h toda semana" cria a rotina certa em ≤2 toques, evento aceita categoria, apagar uma ocorrência pergunta o escopo, e `EventModal` não existe mais.

### 5.4 Etapa 2 — Navegação e a tela Agenda · 3-5 dias

Depende da Etapa 1 (**N5** usa o `ItemForm` de **U1**).

| | Tipo | Ideia |
|---|---|---|
| 1 | R | **N1** Estado na URL: `/semana/:weekStart`, `/dia/:date`, `/mes/:ym`. Destrava deep link, botão voltar, refresh e notificação abrindo o dia certo |
| 2 | R | **N5** ⭐ **Tela `/agenda`** unindo Rotinas + Eventos, com duas visões ("Próximos" · "Rotinas") e filtros de tipo, categoria, status e busca. **Remove `/rotinas` e `/eventos`** (com redirect das rotas antigas) |
| 3 | F | **N6** Tela `/metas` de verdade (lista + histórico por semana); o card continua na Semana |
| 4 | F | **N2** `<Route path="*">` → "não encontrado" com link para a Semana |
| 5 | F | **N3** Login volta ao destino original (`ProtectedRoute` guarda `location.state.from`) |
| 6 | F | **N4** Notificação abre a ocorrência: `sw.ts` lê `data.url`, `notifications.ts` passa `/dia/<date>`. ⚠️ **Mudança aditiva** no payload (1 campo) — não altera agendamento nem dedupe |
| 7 | R | **B1** `GET /week?from=&to=` → `MonthView` cai de 5-6 requests para 1, e o mês para de brilhar inteiro |
| 8 | F | **F6** Filtro por categoria na Semana (o `filterCatId` já existe e está morto nas 3 views) |
| 9 | F | **N8** Gerenciar categorias fora da aba Rotinas (que deixa de existir) + avisar que apagar categoria tira a cor das rotinas |

**Risco:** médio — **N5** muda o mapa mental do app e é a maior refatoração de UI do plano.
**Feito quando:** nenhuma tela guarda data em estado interno, toda visão é linkável, e o nav tem 5 itens.

### 5.4a Etapa 2.5 — Fundação visual (Direção B) · 5 dias

Etapa criada em 09/12/2026, quando a direção visual foi escolhida. **Detalhada em
[`guia-visual.md`](guia-visual.md)** — aqui fica só o resumo e o encaixe no plano.

| # | Tipo | O que |
|---|---|---|
| 1 | R | **V1** `tokens.css` com os **dois temas inteiros** (claro e escuro), incluindo semântica, categorias, elevação, marca e esqueleto |
| 2 | F | **V2** Troca de tema: `auto` / claro / escuro, script anti-flash antes do primeiro paint, `theme-color` por tema, `color-scheme`, View Transition de 260ms |
| 3 | R | **V3** Fontes autohospedadas (Fontsource) com pesos e subset exatos — acaba a dependência do CDN do Google |
| 4 | F | **V4** `WeekRing` (logo = medidor) + kit do PWA gerado de **um** SVG master: `any`, `maskable`, `monochrome`, apple-touch, favicon e splash **clara e escura** |
| 5 | R | **V5** Os 15 componentes base do §6 do guia, cada um com todos os estados, nos dois temas |
| 6 | F | **V6** Camada de motion: corte global de `prefers-reduced-motion`, transições CSS, `withTransition`, `LazyMotion` nos 3 pontos de gesto, header com `scroll-timeline` |
| 7 | R | **V7** Checagem de contraste dos dois temas no CI — build vermelho se um par reprovar |

**Dependência: nenhuma.** Não toca rota, dado nem recorrência, então roda em paralelo com as Etapas
0 e 1. Depois dela a Etapa 3 vira "montar com os componentes que já existem" em vez de "desenhar".

### 5.5 Etapa 3 — Mobile e desktop · ⏳ escopo pendente

O **3A** é consenso das três variantes e entra de qualquer forma. O que está em aberto é parar no 3A, ir até o 3B, ou incluir o 3C.

**3A — Crítico de mobile (2-3 dias).** Sem isso o app não se usa no celular.

| | Tipo | Ideia |
|---|---|---|
| 1 | F | **M1** ⭐ `.btn-skip` (editar/apagar) visível no toque + envelopar os ~25 `:hover` em `@media (hover: hover) and (pointer: fine)` |
| 2 | F | **M2** Alvos ≥44px: `.task-check` (hoje 22px), `.btn-skip` (~25), `.btn-bulk` (28), `.btn-icon` (34), `.view-mode-btn` |
| 3 | F | **M6** `env(safe-area-inset-top)` no `.screen-header` sticky (hoje encosta no notch) + `left/right` em paisagem |
| 4 | F | **M7** Inputs em 16px e liberar pinch-zoom (remove `maximum-scale=1.0, user-scalable=no` de `web/index.html:5`) |
| 5 | F | **M9** `overscroll-behavior: contain` nas listas e sheets — hoje rolar até o fim dispara o `PullToRefresh` e recarrega o app (`App.tsx:68` envolve tudo). **Obrigatório desde a Direção B** (guia §8.4) |
| 6 | F | **M12b** `navigator.vibrate` respeitando "reduzir movimento" (`WeekScreen.tsx:259`, `278`). **Obrigatório desde a Direção B** (guia §8.8) |

**3B — Mobile completo (+2-3 dias).**

| | Tipo | Ideia |
|---|---|---|
| 5 | F | **M3** Swipe na row: ← pular/remover · → marcar feito |
| 6 | F | **M4** Bottom sheet real no compact (handle, `slideUp`, arrastar para fechar — o CSS já está lá, desativado) |
| 7 | F | **M5** Teclado virtual: `scrollIntoView` no foco + `interactive-widget=resizes-content` |
| 8 | F | **P1** Manifest completo: ícone `maskable`, `shortcuts` (Nova rotina / Hoje), `screenshots`, `id`, `scope`, `display_override`, `theme_color` por esquema |
| 9 | F | **P2** `sw.ts`: cache de API por `VITE_API_URL` em vez de `.onrender.com` hardcoded |
| 10 | R | **P3** `React.lazy` nas rotas + split do CSS do cronômetro |

**3C — Desktop de verdade (+3-5 dias).**

| | Tipo | Ideia |
|---|---|---|
| 11 | R | **M11** ⭐ Layout **expanded**: grid de 7 dias denso + painel lateral do dia. Breakpoints nomeados (compact / medium / expanded), atrás de media query — **o mobile não regride** |
| 12 | F | **M10** Atalhos de teclado (`j/k` dia, `t` hoje, `n` novo, `1/2/3` visão) |
| 13 | F | **M8** Visão de 1 dia no grid |

**Risco:** 3A e 3B são baixos (CSS e manifest). **3C** é bastante CSS novo, mas isolado por breakpoint.
**Feito quando:** 3A — dá para editar e apagar com o dedo, nada abaixo de 44px, header fora do notch.

### 5.6 Etapa 4 — Integrações · 4-7 dias

Itens independentes entre si, cada um entregável sozinho. **I5** depende de **F2** (Etapa 1);
**W2** depende das rotas `/dia/:date` de **N1** (Etapa 2). Todos opt-in e desligados por padrão.

| | Tipo | Ideia |
|---|---|---|
| 1 | R | **I9′** Migration aditiva **reduzida**: `Task.externalId`, `Task.externalSource` (`'manual'\|'holiday'`), `Task.readOnly`. **Sem `CalendarAccount` e sem `externalEtag`** — eram só do Google, que saiu do escopo |
| 2 | F | **I3** ⭐ **Assinatura `.ics`** — **desligada por padrão, opt-in explícito** (ver §5.6.1): `GET /calendar/<token>.ics` servindo `VEVENT` individuais gerados pelo `buildWeekOccurrences` que já existe (**não** emitir `RRULE`). Token longo e revogável. Read-only no celular, atualiza a cada ~1h no iOS |
| 3 | F | **I5** ⭐ **Feriados BR** via `date-holidays` (offline), com fallback BrasilAPI — **também opt-in**, com escolha de "só feriados" ou "feriados + facultativos". Materializa 1×/ano como `Task` `type: SCHEDULED`, `externalSource: 'holiday'`, `readOnly: true`, `reminder: false`, nas categorias semeadas **"Feriado"** e **"Facultativo"** |
| 4 | F | **I6** Esconder lápis/lixeira em itens `readOnly` **e** excluí-los de `/dashboard` (`percent`, `total`) e do job de push. ⚠️ Toque **aditivo** em `notifications.ts`: um filtro por `externalSource`, sem mexer em agendamento nem dedupe |
| 5 | F | **I7** **Servidor MCP do Weekly** (`mcp/` no monorepo, stdio, token de serviço): `listar_semana`, `criar_item`, `editar_item`, `marcar_feito`, `adicionar_dia_extra`, `resumo_progresso`. Adaptador fino sobre a API REST que já existe |
| 6 | F | **W1** `GET /widget?token=` — JSON enxuto e somente-leitura para widgets de tela de início (ver §5.6.3). Opt-in, mesmo esquema de token do `.ics`. Campos estáveis + `generatedAt` |
| 7 | F | **W2** Scripts de referência em `widgets/` na raiz do repo: um Scriptable (iOS) e um preset KWGT (Android) consumindo o `W1`; tocar abre `/dia/<date>`. **Fora do build** — ver §5.6.4 |

**Risco:** baixo agora que **I1** saiu. Nenhum destes toca `recurrence.ts`: feriado é só mais uma `Task` pontual, e o `.ics` **consome** o motor em vez de reimplementá-lo.
**Feito quando:** a rotina aparece no calendário do iPhone, feriado aparece com cor própria sem
entrar no progresso nem no push, o Claude cria item por conversa no desktop, e o `GET /widget` serve
o JSON que um Scriptable/KWGT consome. **E com tudo desligado, o app se comporta exatamente como
antes desta etapa.**

#### 5.6.1 Nada de integração liga sozinho

**Regra:** toda integração nasce **desligada**. Nenhum endpoint público existe até o usuário pedir, e
nenhum item entra na agenda dele sem ele ter marcado. O lugar disso é uma seção **Integrações** no
`/perfil`, com um bloco por integração.

**Bloco "Calendário do celular" (`.ics`)**

| Estado | O que existe |
|---|---|
| Desligado (padrão) | **Nenhum token gerado, rota responde 404.** Um cartão explicando o que é, o que aparece e que é só leitura |
| Ao ligar | Gera o token, mostra a URL com **copiar** + QR code, e instruções curtas para iOS / Android / Google Calendar |
| Ligado | Mostra a URL, quando foi acessada pela última vez, **Gerar nova URL** (revoga a antiga) e **Desligar** (apaga o token → rota volta a 404) |

Opções dentro do bloco, todas com padrão conservador:

| Opção | Padrão | Por que existe |
|---|---|---|
| **O que exportar**: tudo · só rotinas · só eventos · só categorias escolhidas | tudo | Pode não querer "tomar remédio" visível no calendário do trabalho |
| **Janela**: próximas 4 / 12 / 26 semanas, e quantas semanas passadas (0 por padrão) | 12 à frente, 0 atrás | Controla tamanho do arquivo e ruído de histórico |
| **Incluir itens pausados / inativos** | não | — |
| **Incluir feriados** (se **I5** estiver ligado) | não | O celular já mostra os feriados dele |
| **Itens sem hora**: como "dia inteiro" ou em um horário fixo | dia inteiro | Rotina sem hora viraria evento à meia-noite |
| **Privacidade do título**: título real · só a categoria · texto fixo ("Weekly") | título real | A URL é por token, mas quem tiver o link lê os títulos |
| **Lembrete no `VALARM`** | não | Senão o lembrete toca duas vezes: push do Weekly + alarme do celular |

⚠️ Deixar claro na própria tela, não só na doc: a URL **é a credencial** — quem tem o link vê a
agenda, sem senha. Por isso: token longo e aleatório, revogável a qualquer momento, `Cache-Control:
private`, `X-Robots-Tag: noindex`, rate limit por token, e **nada de dado pessoal na URL**
(só o token opaco).

**Bloco "Feriados"**

Desligado por padrão. Ao ligar: escolher **só feriados nacionais** ou **feriados + pontos
facultativos** (categorias separadas, cores distintas), e **o ano corrente** ou **ano corrente + o
próximo**. Desligar remove os itens `externalSource: 'holiday'` e pergunta se deve manter as
categorias criadas. Feriado nunca gera push nem entra no `percent` do dia.

**Bloco "MCP"**

Desligado por padrão. Ao ligar: gera um **token de serviço** separado do login (mostrado uma única
vez), com escopo escolhido — **só leitura** ou **leitura e escrita** — e botão de revogar. A lista de
acessos recentes fica visível. Ver §5.6.2.

#### 5.6.2 MCP: o que dá e o que não dá

**Como funciona:** o servidor MCP é um processo pequeno (`mcp/`, Node, stdio) que roda **na máquina
do usuário** e fala com a API do Weekly por HTTP com o token de serviço. O Claude no desktop é
configurado para iniciá-lo; a partir daí, conversar com o Claude permite criar, consultar e marcar
itens no Weekly de verdade — os dados vão para o mesmo banco que o app usa, então aparecem no celular
no próximo refresh.

| Dá | Não dá |
|---|---|
| Criar, editar, consultar e marcar itens conversando, no desktop | Usar pelo **celular** — o app móvel do Claude não roda servidor MCP local |
| Cadastro em massa ("importa essas 30 rotinas") | Funcionar **sozinho**, sem ninguém conversando: não é automação nem agente que vigia a agenda |
| Depurar o motor ("por que a quinzenal não caiu nesta semana?") | Fazer o que as tools não expõem (são ~6; o resto continua só no app) |
| Rodar com a API publicada **ou** local | Dispensar o app: o uso no dia a dia continua sendo o PWA |

**Para o celular, se um dia fizer falta:** seria preciso um MCP **remoto** (HTTP + OAuth) em vez de
local, registrado como conector. Está recusado na §7 por esforço sem retorno para 1 usuário — mas
é uma porta aberta, não um beco sem saída. A escolha de hoje (stdio local) não impede a de amanhã.

#### 5.6.3 Widgets na tela de início

**O limite duro, verificado:** um PWA **não** fornece widget nativo de tela de início, nem no iOS nem
no Android. Existe um membro `widgets` no web app manifest, mas ele é **exclusivo do Widgets Board do
Windows 11** via Edge, e ainda em incubação na WICG — não tem nada a ver com a home do celular. No
iOS, widget é WidgetKit, que exige app nativo. No Android, é `AppWidgetProvider`, que exige APK.
O que o manifest dá no celular é `shortcuts` (menu de atalhos no toque longo do ícone), que **não** é
widget. Então: dá para ter widget personalizado, mas não vem do PWA.

Três níveis, do mais barato ao mais caro:

**Nível 1 — de graça, cai no colo com o `.ics` (0 dias)**

Assinando o calendário do Weekly (**I3**), os itens passam a aparecer no **widget nativo de
calendário** que o iPhone e o Android já têm na home.

- ✅ Custo zero: é efeito colateral de uma integração já planejada.
- ❌ Tem a cara do app de calendário, não do Weekly. Sem progresso, sem streak, sem "marcar feito".
- ❌ Atualiza no ritmo da assinatura (~1h no iOS).

**Nível 2 — widget personalizado, sem loja de app (~1-2 dias) · recomendado**

A API expõe **W1** (`GET /widget?token=`) devolvendo um JSON pequeno — itens de hoje, próximo item,
percentual do dia, streak, contagem regressiva. Aí, por plataforma:

| Plataforma | Como | Observação |
|---|---|---|
| **iOS** | **Scriptable** (app grátis): um script JS faz `new Request(url).loadJSON()` e monta um `ListWidget` nativo. Layout, fonte, cor e tamanho totalmente seus | Alternativa sem código: apps tipo *API Widgets*, que transformam um endpoint JSON em widget |
| **Android** | **KWGT** + Kustom Flows: busca o JSON num intervalo, guarda numa variável e as fórmulas do widget leem os campos | Personalização ainda maior que no iOS |

- ✅ Visual **inteiramente personalizado** — é o que você pediu.
- ✅ Nenhuma loja, nenhuma conta de desenvolvedor, nenhum app nativo para manter.
- ✅ Tocar no widget abre o dia certo no PWA — **depende das rotas da Etapa 2** (`/dia/:date`).
- ⚠️ Exige instalar um app de terceiro e colar/ajustar um script (uma vez por celular).
- ⚠️ A frequência de atualização é do sistema operacional, não nossa. O iOS é avarento com widget e
  não garante intervalo; na prática são alguns minutos a algumas dezenas de minutos.
- ⚠️ Não tem botão: é leitura. Marcar feito direto do widget é Nível 3.

**Nível 3 — widget nativo de verdade (grande, fora do escopo)**

Um app-casca nativo por plataforma mais a extensão de widget.

| | iOS | Android |
|---|---|---|
| Linguagem | Swift + WidgetKit | Kotlin + `AppWidgetProvider` |
| Custo de conta | **Apple Developer Program, anual** — com Apple ID grátis a instalação expira em ~7 dias | Sideload do APK é grátis; Play Store é taxa única |
| Botão "marcar feito" no widget | Sim (App Intents, iOS 17+) | Sim, sempre |
| Esforço | **G** — duas bases de código, duas linguagens, duas manutenções |

**Decidido:** ✅ **Níveis 1 e 2** (`W1` + `W2`, ambos na Etapa 4). ❌ **Nível 3 recusado** — só
reentra se "marcar feito sem abrir o app" virar necessidade real. Note que o Nível 3 é o mesmo
investimento que daria widget de tela de bloqueio e Live Activity.

O JSON do **W1** deve ser pensado para os três níveis desde o começo: campos estáveis, nomes em
inglês, sem HTML, e um `generatedAt` para o widget saber se está velho.

#### 5.6.4 Pegada zero no app

**Regra, decidida pelo usuário:** o app **não ganha nada de widget**. Ele só passa a *expor os
dados*; quem quiser widget vai lá, instala o app de terceiro ou usa o widget de calendário, por
conta própria. Nada no Weekly muda de comportamento por causa disso.

**O que existe dentro do app** (e só isso):

| | O quê |
|---|---|
| 1 | Um bloco **"Widget"** na seção Integrações do `/perfil`, **desligado por padrão**, que gera/revoga o token e mostra a URL com copiar — mesmo padrão do `.ics` (§5.6.1) |
| 2 | A rota `GET /widget?token=` na API, que **responde 404 enquanto não houver token** |

**O que explicitamente NÃO entra:**

- ❌ Nenhum item novo no menu, nenhuma tela nova, nenhuma aba.
- ❌ Nenhum banner, tooltip, badge, "novidade!" ou convite para instalar nada.
- ❌ Nenhum passo a mais em criar, editar, apagar ou marcar feito.
- ❌ Nenhuma dependência nova no `web/` — o `package.json` do front não muda por causa disso.
- ❌ Nenhum arquivo de widget no bundle: os scripts ficam em **`widgets/`** na raiz do repo, como
  material de referência versionado. **Fora do build do Vercel**, fora do `web/`, fora do `api/`.
- ❌ Nenhuma telemetria de quem acessou, além do "último acesso" que o token já mostra.

**Consequência boa:** se você nunca ligar o bloco, o Weekly fica **byte-idêntico** ao que seria sem
essa feature — a rota responde 404 e o resto do app não sabe que ela existe. E se ligar e depois
desligar, volta ao mesmo estado.

**Consequência a aceitar:** os scripts em `widgets/` são **referência, não produto**. Eles vão
precisar de ajuste manual seu no celular (colar a URL, escolher o tamanho), e se o Scriptable ou o
KWGT mudarem de API, quebram sem o app perceber. Isso é o preço de não ter app nativo — e é o preço
certo aqui.

### 5.7 Etapa 5 — Polimento · depois do design

| | Tipo | Ideia |
|---|---|---|
| 1 | F | **F7** Streak **por rotina** + heatmap anual (hoje o streak é só global) |
| 2 | F | **F8** Expor "pulei" vs "não fiz" na UI (`Completion.skipped` já existe no banco) |
| 3 | F | **F9** Arrastar/clicar no TimeGrid para criar e mover (usa o `onToggle` que hoje é prop morta) |
| 4 | F | **F10** Ritual "planejar o dia" / "encerrar o dia" reusando notas + progresso |
| 5 | F | **P4** Background Sync: enfileirar `PUT /completions` offline em vez de recusar |
| 6 | R | **B2** Tipar as rotas com `fastify-type-provider-zod` de verdade (schema por rota) |
| 7 | R | **D1** Atualizar `CLAUDE.md`, `api/CLAUDE.md`, `web/CLAUDE.md`: nav de 5 itens, `/agenda`, `ItemForm`, `.ics`, MCP + registrar a restrição de deploy `TZ` ≤ UTC |

### 5.7a Etapa 6 — Dívidas pequenas e rede de proteção · 3-4 dias

Os 13 itens da §9 acatados em 09/12/2026. Nenhum depende de outro, nenhum toca `recurrence.ts`, e
**todos cabem em qualquer janela livre** — não esperam etapa nenhuma. (**T** = teste.)

**Primeiro, porque reduzem risco:**

| | Tipo | Ideia |
|---|---|---|
| 1 | T | **T4** ⭐ Testes do job de notificações com fuso fixo. Hoje zero; é a segunda peça mais frágil do projeto, depois do motor. **Só mexe em arquivo de teste** — é o único item do plano inteiro que *protege* o push em vez de adicionar superfície |
| 2 | R | **B7** Validar formato e coerência no `taskInputSchema` (`date`/`startTime` com regex; `monthly_date` exigindo `monthlyDay`) — `tasks.routes.ts:6-29`. Hoje dá para gravar uma rotina mensal **sem dia**, que depois simplesmente nunca aparece |
| 3 | R | **P5** Limpar o cache de API do service worker no logout — hoje respostas autenticadas ficam até 24h no Cache Storage (`main.tsx:36` vs `sw.ts:21`) |

**Depois, o que você sente usando:**

| | Tipo | Ideia |
|---|---|---|
| 4 | F | **P6** Troca de service worker sem `reload()` duro: avisar "nova versão disponível" e recarregar quando não houver formulário aberto (`main.tsx:14-18`). Hoje você perde o que estava digitando |
| 5 | R | **E5** `/tasks?recurring` e `/tasks?scheduled` da Semana viram `enabled` sob demanda: 3 requests no primeiro paint viram 1 (`WeekScreen.tsx:74-82`) |
| 6 | F | **E4** `WeekGoalsCard` com esqueleto em vez de `return null`, para a tela não pular (`GoalsCard.tsx:484`). Usa o componente de esqueleto da Etapa 2.5 |
| 7 | F | **M12a** Não envolver `/auth` e `/foco` no `PullToRefresh` (`App.tsx:68`) |

**Por fim, a limpeza de backend e cache:**

| | Tipo | Ideia |
|---|---|---|
| 8 | R | **B3** Tirar o `findUserById` do `preHandler` global — hoje é uma query ao Postgres por request (`app.ts:67`) |
| 9 | R | **B6** `PATCH /tasks/:id` devolvendo **400** em erro de validação em vez de 404 (`tasks.routes.ts:78-80`) |
| 10 | R | **B4** Índice em `Task.deletedAt` (ou composto `userId, type, deletedAt`) — `schema.prisma:81` |
| 11 | R | **B5** `@@unique([userId, name])` em `Category` (`schema.prisma:38-48`) |
| 12 | R | **B8** Trocar os `$executeRaw`/`$queryRaw` de `ExtraOccurrence` pelo client Prisma (`upsert`) — `tasks.service.ts:164-176`, `187-195` |
| 13 | R | **E6** Invalidar `['week', weekStartISO]` em vez de `['week']` onde der (`TasksScreen.tsx:322`, `WeekScreen.tsx:731`) |

**Risco:** baixo, com três ressalvas concretas. **B4** e **B5** pedem migration, e a do **B5** falha se
já existirem categorias de mesmo nome — conferir os dados antes de escrevê-la. **B8** mexe em
`ExtraOccurrence`, que alimenta o motor pela *entrada*: o `week.service.test.ts` tem de passar antes
e depois, sem exceção.
**Feito quando:** o job de notificações tem teste com fuso fixo, a API recusa rotina mensal sem dia,
o logout não deixa resposta autenticada em cache, e a Semana abre com 1 request.

### 5.8 O que saiu do plano

| Item | Status |
|---|---|
| **I1** Google Calendar read-only | Fora desta rodada. Reentra como etapa isolada: precisa de `externalEtag` + `CalendarAccount` (que **I9′** deixou de fora), OAuth em modo Testing, `syncToken` com full-resync em 410, e polling de 15min no `setInterval` que já existe |
| **I2** Google two-way · **I4** CalDAV · **I8** MCP exposto na internet | Recusados, ver §7 |
| **W3** Widget nativo (iOS WidgetKit / Android Kotlin) | Fora do escopo por ora. Exige app-casca nativo por plataforma e conta paga de desenvolvedor no iOS; o Nível 2 (§5.6.3) entrega o visual personalizado sem nada disso. Reentra se "marcar feito sem abrir o app" virar necessidade |
| Tudo da §7 | Recusado com motivo |

### 5.9 Sequência e dependências

```
Etapa 0 ──► Etapa 1 ──► Etapa 2 ──────────────────► Etapa 5
   │           │  └─ F2 ───────────┐     │
   │           └───────────────────┼─────┴──► Etapa 4
   │                               │          I3 · I5 · I7 · W1 · W2
   ├──► Etapa 2.5 (fundação visual, em paralelo) ──┐
   │                                               ▼
   ├──────────────────────────────────► Etapa 3 (3A a qualquer momento; 3B/3C depois da 2 e da 2.5)
   │
   └──► Etapa 6 (solta: cabe em qualquer janela livre)
```

- **Etapa 0 → todas:** `queryKeys` e `dates.ts` são usados por todo o resto.
- **F2 (Etapa 1) → I5 (Etapa 4):** feriado precisa de categoria no formulário.
- **U1 (Etapa 1) → N5 (Etapa 2):** a tela Agenda usa o formulário único.
- **N1 (Etapa 2) → W2 (Etapa 4):** o widget precisa de `/dia/:date` para o toque abrir o dia certo.
- **F11 (Etapa 1) → F9 (Etapa 5):** arrastar no grid precisa do diálogo de escopo.
- **Etapa 2.5 → Etapa 3:** as telas da Etapa 3 são montadas com os tokens e componentes da 2.5.
  Fazer a 3 antes significa desenhar duas vezes e depois retrabalhar nos dois temas.
- **3A é independente** e pode entrar a qualquer momento, inclusive antes da Etapa 1 — é quase todo CSS.
- **Nada da Etapa 4 é pré-requisito de nada.** É a etapa mais fácil de postergar ou fatiar: cada
  item liga sozinho e, desligado, não existe para o app (§5.6.4).
- **Etapa 6 não depende de nada e nada depende dela** — mas **T4** e **B7** valem cedo: um cobre o
  job de push com teste, o outro fecha a porta para rotina mensal sem dia. São os dois únicos itens
  do plano que *reduzem* risco em vez de adicionar superfície.

**Total:** 22-30 dias sem a Etapa 5 — já com os 5 dias da Etapa 2.5, os 3-4 da Etapa 6 e o dia do
**F11** na Etapa 1 —, dependendo da variante da Etapa 3 (3A: ~22 · 3A+3B: ~25 · 3A+3B+3C: ~30).
Rodando a 2.5 em paralelo com as Etapas 0/1, e contando que ela encurta a Etapa 3, o total realista
cai 2-3 dias.

---

## 6. Melhores ideias (ranqueadas)

Uma linha cada, decidível. Ordem = impacto ÷ esforço, considerando que é um app pessoal de 1 usuário
no celular.

| # | Ideia | Esforço | Por que é top |
|---|---|---|---|
| 1 | **M1** — Tornar os botões de editar/apagar visíveis no celular (`index.css:585-591`) | **P** | A função que você mais reclama é **invisível** no dispositivo principal. Uma linha de CSS |
| 2 | **F1** — Entrada por linguagem natural (`"academia terça 7h toda semana"`) | **M** | Resolve "criar rotina é ruim" de frente. É o que Fantastical faz de melhor |
| 3 | **U1+U2** — Formulário único (rotina = evento) em 2 níveis (essencial / mais opções) | **M** | Mata 250 linhas duplicadas e o paredão de 15 campos. Sem migration, sem mexer no motor |
| 4 | **I3** — Assinatura `.ics` (rotina do Weekly no calendário do celular) | **P** | 90% do valor de "integrar com a agenda do celular" por 10% do esforço do Google |
| 5 | **T1** — Ampliar os testes de recorrência de 5 → 20 casos | **P** | É o que torna todo o resto seguro. Sem isso, nada acima deveria começar |
| 6 | **N1** — Estado na URL (`/dia/:date`, `/semana/:weekStart`) | **M** | Destrava deep link, voltar, notificação abrindo o dia certo, refresh |
| 7 | **I5** — Feriados BR como `Task` `readOnly` na categoria "Feriado" | **P** | Pedido direto, e cai perfeitamente no modelo que já existe |
| 8 | **M11** — Layout desktop real: grid denso + painel lateral do dia | **G** | É literalmente "ter dois designs". Hoje desktop = mobile esticado |
| 9 | **E1+E2** — Fábrica de query keys + os 3 bugs de desatualização | **P** | Os bugs são reais e reproduzíveis; a fábrica evita os próximos |
| 10 | **N5** — Tela "Agenda" única no lugar de Rotinas + Eventos | **M** | Tira o usuário de decidir "isso é rotina ou evento?" antes de cadastrar |
| 11 | **M2+M3+M4** — 44px, swipe na row, bottom sheet de verdade | **M** | É o que transforma "site no celular" em "app" |
| 12 | **M10** — Atalhos de teclado no desktop | **P** | O jeito Cron/Notion Calendar. Barato e muda a sensação |
| 13 | **F9** — Clicar/arrastar no TimeGrid para criar e mover | **M** | O grid hoje é um pôster: `onToggle` chega e nunca é usado |
| 14 | **I7** — Servidor MCP do Weekly | **M** | Linguagem natural de graça no desktop + ferramenta de migração e depuração do motor |
| 15 | **F7** — Streak por rotina + heatmap | **M** | Feature de retenção mais barata que falta (hoje o streak é só global) |
| 16 | **I1** — Google Calendar read-only com `syncToken` | **G** | Valor alto, mas é o item mais arriscado e o mais postergável |
| 17 | **P1** — Manifest completo (maskable, shortcuts, screenshots) | **P** | "PWA de verdade" começa aqui; `shortcuts` é criação rápida de graça |
| 18 | **F2** — Categoria no formulário de evento | **P** | Pré-requisito de I5 e de evento colorido |
| 19 | **T2** — "Hoje" e "início da semana" centralizados (7 `toISOString()` em UTC) | **P** | Classe de bug que já te morde silenciosamente de noite |
| 20 | **P3** — `React.lazy` nas rotas + split do CSS | **P** | Abertura mais rápida no celular, sem mexer em nada visível |

---

## 7. Menos relevantes (ou a evitar)

Explicitamente **não** recomendo priorizar:

| Ideia | Por que não |
|---|---|
| **Google Calendar two-way sync** | Mapear o motor de recorrência para `RRULE` (`biweekly` com âncora, `monthlyWeek: -1`, `yearly`) é o caminho mais rápido para quebrar exatamente o que você pediu para não perder. Se um dia: só eventos pontuais sobem |
| **Webhooks/push do Google** (`events.watch`) | Canal que expira, job de renovação, segredo de verificação — para ganhar latência que polling de 15min já entrega em 1 usuário |
| **Servidor CalDAV** | Esforço G. O `.ics` por assinatura (**I3**) entrega o resultado prático por uma fração |
| **Usar um MCP de calendário de terceiros como integração do app** | Confusão de categoria: eles dão acesso a **você**, não ao Weekly. Como ferramenta pessoal paralela: beleza, instale, custo zero |
| **Agendamento automático por IA** (estilo Motion) | O mercado mostra que é o que mais afasta usuário; e num app pessoal você já sabe sua agenda |
| **Migrar `Task` para duas tabelas** (`Routine` / `Event`) | Migration arriscada, FK de `Completion`/`ExtraOccurrence`/`TaskStep` para refazer, motor para reescrever — em troca de pureza de modelo. **O problema é de UI, não de schema** |
| **Persistir ocorrências no banco** | Mataria o motor. Nunca |
| **Trocar TanStack Query por outra coisa** | Está certo para o caso. O problema é só a falta de fábrica de keys (**E1**) |
| **Adotar react-hook-form nos modais** | Está nas deps e sem uso. Com **U1** reduzindo a 1 formulário, `useState` + um Zod em `shared/` resolve. Não vale a migração por si |
| **Multi-usuário / compartilhar agenda** | Fora de escopo declarado |
| **Reescrever `notifications.ts`** | Funciona, tem lógica de fuso por device que levou bugs para acertar, e zero testes. **Só mudanças aditivas** (ex.: `url` no payload, filtrar `externalSource`) |
| **App nativo / Capacitor** | PWA bem feito (onda 3) entrega notch, safe area, push, instalação e offline. Nativo só se precisar de widget de tela inicial ou calendário nativo bidirecional |
| **Turborepo / npm workspaces** | 3 pacotes, 1 dev. O ganho não paga a mudança de todos os scripts e deploys |
| **Tela de Notas separada** | A nota do dia dentro da Semana (`WeekScreen.tsx:659-670`) está no lugar certo |
| **Visão de ano** | Bonito, pouco usado. Heatmap de streak (**F7**) entrega a mesma sensação com utilidade |

---

## 8. Mapa de risco × motor

| Ideia | Toca `recurrence.ts`? | Toca `notifications.ts`/`sw.ts` push? | Mitigação |
|---|---|---|---|
| T1, T3, E1, E2, N1-N3, N5-N7, U1, U2, F1-F6, M*, P1-P3, B1, B2, D1 | **Não** | **Não** | — |
| T2 (datas centralizadas) | **Não** — só passa `today` de fora | Não | T1 primeiro; `recurrence.ts` fica byte-idêntico |
| N4 (notificação abre o dia) | Não | **Sim, aditivo** — 1 campo novo no payload | Não alterar nada do agendamento/dedupe |
| I5 (feriados) | Não — entram como `TaskLike` | **Sim, aditivo** — filtrar `externalSource` | Teste: feriado não aparece no push nem no `percent` |
| I1 (Google read-only) | Não — `TaskLike` adicional em `/week` | Não | Nada do Google é persistido como ocorrência |
| I3 (`.ics`) | Não — **consome** `buildWeekOccurrences` | Não | Reusar o motor em vez de emitir `RRULE` |
| F9 (arrastar no grid) | Não — grava `extraDays`/`Task.date` pela API existente | Não | Arrastar rotina = decidir "só este dia" vs "toda" → reusar o diálogo de **F11** |
| I7 (MCP) | Não — fala HTTP com a API | Não | Token de serviço separado |

Nenhuma das 20 melhores ideias exige editar `shared/src/recurrence.ts`. Isso é intencional.

---

## 9. Anexo — o que sobrou, em linguagem simples

**Decidido em 09/12/2026.** Das ideias que restavam aqui: **13 foram acatadas** e viraram a
[Etapa 6](#57a-etapa-6--dívidas-pequenas-e-rede-de-proteção--3-4-dias), **3 já eram obrigatórias**
por causa do guia visual e foram para as Etapas 1 e 3A, **2 foram descartadas** com motivo, e **3
integrações** ficaram de fora.

### 9.1 Acatadas — são a Etapa 6

**P6 · E5 · E4 · M12a · T4 · B7 · P5 · B3 · B6 · B4 · B5 · B8 · E6**

Cada uma está descrita na §5.7a com o arquivo e a linha. Resumo do que entrou: teste do job de push,
validação de entrada na API, limpeza de cache no logout, atualização do app sem perder formulário,
Semana abrindo com 1 request em vez de 3, esqueleto nas metas, gesto de recarregar só onde faz
sentido, uma query a menos por request, erro 400 em vez de 404, dois índices, SQL cru virando Prisma,
e invalidação de cache por semana.

### 9.2 Já eram obrigatórias: foram para as etapas

| Código | Por quê | Onde foi |
|---|---|---|
| **F11** | O guia desenhou o diálogo de escopo como componente obrigatório (§6.12), e o **F9** depende dele | **Etapa 1** |
| **M9** | Guia §8.4: rolar até o fim da lista não pode recarregar o app | **Etapa 3A** |
| **M12b** | Guia §8.8: a vibração respeita "reduzir movimento" | **Etapa 3A** |

### 9.3 Já estavam resolvidas

| Código | O que era | O que aconteceu |
|---|---|---|
| **F12** (deste anexo) | Tirar a gestão de categorias da aba Rotinas | É o **N8** da Etapa 2. ⚠️ E o código `F12` já estava em uso por **outro** item, na Etapa 1 (corrigir `date = hoje` e a âncora quinzenal em UTC) |
| **E3** | Deixar o mês na URL em vez de guardar no estado da tela | Sai de graça com o **N1** da Etapa 2 |

### 9.4 Descartadas, com motivo

- **F13 — criar/editar com resposta instantânea.** O guia escolheu o oposto **de propósito** (botão
  de carregando com largura travada, §6.1): criar pode falhar por conflito de horário, e um item que
  aparece e some é pior que meio segundo de espera. Reentra se o conflito de horário deixar de ser
  um erro possível.
- **F14 — modelos de rotina prontos.** Com o parser (**F1**, Etapa 1), digitar *"academia seg qua
  sex 7h"* é mais rápido que achar um modelo numa lista.

### 9.5 Integrações que ficaram de fora

| Código | Em palavras | Veredito |
|---|---|---|
| **I2** | Importar um `.ics` uma vez, para trazer o que já está no Google/Apple | **P.** Faz sentido **uma vez**, no começo. Não acatado agora |
| **I4** | Servidor CalDAV próprio (ou um Radicale ao lado) | **G. Não recomendo** — §7 explica |
| **I8** | Usar MCPs de calendário de terceiros como ferramenta sua, fora do repositório | **~0.** Não toca o app; o valor fica fora dele |

---

## 10. Fontes

Mercado e produtos:
- [The 8 Best Calendar Apps in 2026](https://dupple.com/learn/best-calendar-apps)
- [9 Best AI Calendar Apps in 2026 (Morgen)](https://www.morgen.so/blog-posts/best-ai-calendar-apps)
- [Best Fantastical Alternatives in 2026 (Aftertone)](https://www.aftertone.io/guides/best-fantastical-alternatives/)
- [9 Best Notion Calendar Alternatives in 2026](https://www.usecarly.com/blog/notion-calendar-alternatives/)
- [Differentiation in personal productivity apps: tools for ADHD](https://iterativeimprovements.substack.com/p/differentiation-in-personal-productivity)
- [Personal single source of truth: Akiflow](https://itsprobablynothing.substack.com/p/personal-single-source-of-truth-akiflow)
- [Akiflow reviews (Trustpilot)](https://ch.trustpilot.com/review/akiflow.com)

Google Calendar API:
- [Push notifications — Google Calendar API (oficial)](https://developers.google.com/workspace/calendar/api/guides/push)
- [Events: watch — referência (oficial)](https://developers.google.com/workspace/calendar/api/v3/reference/events/watch)
- [How to build a real-time Google Calendar API integration (Nango)](https://nango.dev/blog/how-to-build-a-real-time-google-calendar-api-integration/)
- [Calendar API Compared: Google, Microsoft, CalDAV (Nylas)](https://cli.nylas.com/guides/calendar-api-comparison)
- [Google Calendar Sync PRD (gist)](https://gist.github.com/tyler-dane/f90243ecc79743943256a65685207c9a)

Feriados:
- [Brasil API (freepublicapis)](https://www.freepublicapis.com/brasil-api)
- [Brazilian Holidays API — docs](https://feriadosapi.com/en/docs)
- [Feriados 2026 no Brasil](https://feriadosapi.com/en/calendar/2026)

MCP:
- [Every Calendar MCP Server, Ranked (mai/2026)](https://calendarmcp.ai/blog/every-calendar-mcp-server-may-2026)
- [ni-c/caldav-mcp](https://github.com/ni-c/caldav-mcp)
- [Hosting My Own Google Calendar MCP Server](https://www.mastarcheeze.com/blog/google-calendar-mcp-server/)
- [Calendar MCP Servers (Glama)](https://glama.ai/mcp/servers?query=Calendar)

> ⚠️ Números não confirmados em doc oficial, marcados no texto: TTL do canal de watch (~30 dias),
> validade mínima do `syncToken` (~7 dias), e a divergência entre fontes sobre quantos feriados
> nacionais o Brasil tem em 2026 (10 vs 11) e se o Carnaval é feriado ou ponto facultativo.
