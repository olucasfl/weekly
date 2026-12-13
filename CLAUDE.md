# Weekly — Spec (índice)

Fonte de verdade do monorepo. **Deploys são separados** (web→Vercel, api→Render/Railway/Fly) — por
isso a spec detalhada de cada pacote vive nele:

- [`api/CLAUDE.md`](api/CLAUDE.md) — backend: rotas, auth, integrações, testes, deploy
- [`web/CLAUDE.md`](web/CLAUDE.md) — frontend: telas, estado, client HTTP, PWA, deploy
- [`docs/guia-visual.md`](docs/guia-visual.md) — **o desenho**: tokens, componentes, movimento, acessibilidade
- [`docs/refatoracao-2026.md`](docs/refatoracao-2026.md) — o plano executado em dez/2026, e o que foi recusado e por quê

Este arquivo só traz o que é genuinamente **compartilhado** pelos dois — não duplique rotas/telas
aqui, mantenha isso nos específicos.

## 1. Propósito

App pessoal de rotina semanal (PWA). Um usuário cadastra rotinas (recorrentes) e eventos (data
única ou intervalo), marca como feito ou pulado, acompanha metas semanais e progresso, e recebe
lembrete no celular por push.

## 2. Pacotes

| Pacote | O que é | Deploy | Spec |
|---|---|---|---|
| `api/` | Fastify + Prisma + Postgres | Render/Railway/Fly | [api/CLAUDE.md](api/CLAUDE.md) |
| `web/` | React + Vite, PWA | Vercel | [web/CLAUDE.md](web/CLAUDE.md) |
| `shared/` | não publicado; importado via alias `@shared/*`. **Hoje só o `api/` de fato importa** (`recurrence.ts` e `dates.ts`). O alias existe no `tsconfig.json` do `web/`, mas nenhuma tela o usa | — (§4) |
| `mcp/` | servidor MCP local (stdio, 7 tools) — roda na máquina do usuário, fala com a API por HTTP. O remoto (`POST /mcp`) vive em `api/` | não é deployado | [mcp/README.md](mcp/README.md) |
| `widgets/` | script Scriptable (iOS) e guia KWGT (Android) para widget de tela inicial | **fora do build** | [widgets/README.md](widgets/README.md) |

Sem Docker, sem Turborepo/Nx, sem npm workspaces. Rodar local a partir da raiz:
`npm run dev:api` (na prática `npm --prefix api run start:dev` — ver ressalva em
[api/CLAUDE.md](api/CLAUDE.md)) e `npm run dev:web`.

## 3. Domínio (Prisma — `api/prisma/schema.prisma`)

| Model | Campos-chave | Nota |
|---|---|---|
| User | email, password (hash), emailVerified, tokens de verificação/reset/troca-email | 1 usuário = todos os dados abaixo via `userId` |
| Task | title, type(`RECURRING`\|`SCHEDULED`), weekdays[], date, endDate, startTime/endTime, recurrenceType, biweeklyAnchor, monthlyDay, monthlyWeekday, monthlyWeek, yearlyMonth, important, countdownDays, active, deletedAt, pausedUntil, **externalSource, externalId, readOnly** | linha única representa rotina OU evento; ocorrências são *derivadas*, não persistidas |
| ExtraOccurrence | taskId, date | dia extra adicionado manualmente a uma rotina |
| Completion | taskId, date, done, **skipped**, **removed** | estado por ocorrência (`userId+taskId+date`) |
| TaskStep / StepCompletion | checklist de uma task, e o estado dele por dia | |
| Goal / GoalProgress | title, target, weekStart (null = toda semana) · contador semanal | |
| Category | name, color | `@@unique(userId, name)` |
| Note | date, content | 1 por dia |
| PushSubscription | endpoint, p256dh, auth, timezone | web push (VAPID); o `timezone` é por aparelho |
| **Integration** | kind (`ics`\|`widget`\|`mcp`\|`holidays`), enabled, token, options | nasce desligada; sem token, a rota pública é 404 |
| StudySession | cronômetro de estudo | liberado por usuário |

`shared/src/schemas.ts` tem os Zod schemas de input (task/category/goal).

### Os dois estados que não são "feito"

- **`skipped`** — "pulei". A ocorrência **continua aparecendo**, com chip e sem risco, e **não
  conta** no denominador do progresso. Sumir seria indistinguível de nunca ter caído naquele dia.
- **`removed`** — "apaguei só este dia". Some da Semana de vez, ao contrário do `skipped`. Sempre
  vem junto com `skipped: true`, então progresso, streak e push o tratam como pulado sem mudar.
  Só `deleteTask(scope: 'one')` o liga; desfazer o pulo o desliga.
- **`readOnly`** — veio de fora (hoje, feriado). Sem lápis, sem lixeira, sem caixa de marcar; fora
  do progresso, do streak e do push.

## 4. Motor de recorrência — `shared/src/recurrence.ts`

`buildWeekOccurrences(tasks, weekStart, today)` → expande Tasks em ocorrências (`{task, date}`)
dentro de **uma semana de 7 dias**. **Não há tabela de ocorrências no banco** — tudo é calculado
a partir de Task + ExtraOccurrence. É a peça mais delicada do projeto (histórico de bugs: âncora
quinzenal resetando, rotina anual rejeitada, mensal por dia-da-semana sumindo — ver git log).

`recurrenceType`:
- `weekly` — `weekdays[]` toda semana
- `biweekly` — `weekdays[]` + `biweeklyAnchor` (segunda de referência); só em semanas pares de distância
- `monthly_date` — `monthlyDay` (dia fixo do mês)
- `monthly_weekday` — `monthlyWeekday` + `monthlyWeek` (`-1` = última do mês)
- `yearly` — `monthlyDay` + `yearlyMonth`

`type: SCHEDULED` com `date` (+ `endDate` opcional) = evento pontual; não usa `recurrenceType`.

`deletedAt` = soft-delete a partir de uma data. `date` em Task recorrente = data de início.
`extraDays` (via ExtraOccurrence) adiciona dias avulsos.

**Faixas maiores que uma semana** não mudam o motor: quem precisa de um mês (`/week?from=&to=`, o
`.ics`, o mapa do ano) chama `buildWeekOccurrences` em **blocos de 7 dias** e deduplica por
`taskId:date`. Foi assim de propósito — reimplementar a expansão para N dias é como se quebra isto.

> ### Duas regras que não se negociam
>
> 1. **`shared/src/recurrence.ts` não se edita.** Nem para acrescentar um campo opcional. Precisou
>    de um campo novo na resposta? Passe por cima com cast em `week.service.ts`, como `readOnly`
>    faz. Ao alterar mesmo assim: **rode `api/src/modules/week/week.service.test.ts`**.
> 2. **`api/src/jobs/notifications.ts` só recebe mudança aditiva.** O push funciona e é o que torna
>    o app útil. Rode `api/src/modules/../jobs/notifications.test.ts`.

## 5. Convenções globais

- Datas trafegam como `string` ISO (`YYYY-MM-DD`), não `Date`, em toda fronteira API/front/DB,
  salvo `DateTime` explícito no schema. **Nunca `new Date().toISOString()` para a data do usuário**:
  é UTC, e no Brasil vira amanhã depois das 21h. Use `todayISO()` de `shared/src/dates.ts`.
- UI e rotas em português (pt-BR). Mensagem de erro também — ela chega à tela.
- Validação de input via Zod nos dois lados. No backend, **declarada na rota**, não dentro de
  `try/catch` (ver api/CLAUDE.md §2).
- Erro da API é sempre `{statusCode, message}`.

## 6. Fora de escopo

Multi-usuário compartilhado, mobile nativo, integração de calendário **de entrada** (ler o Google
Calendar). Nada disso existe; não assumir.

(O MCP **remoto** existe: `POST /mcp` na própria API, aberto a qualquer usuário, cada um com o seu
token. Ver [api/CLAUDE.md](api/CLAUDE.md) §6.2 — o que ele alcança é decisão de segurança.)

O `.ics` é de **saída e só leitura**: o Weekly publica a agenda, não importa a sua.
