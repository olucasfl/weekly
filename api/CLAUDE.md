# Weekly API — Spec

Spec do backend. Deploy independente do front (Render/Railway/Fly) — este pacote não sabe nada
de UI. Para o domínio compartilhado (modelo de dados, motor de recorrência), ver
[`../CLAUDE.md`](../CLAUDE.md).

> Reescrito em 09/12/2026, ao fim da refatoração de [`../docs/refatoracao-2026.md`](../docs/refatoracao-2026.md).

## 1. Stack

Node + TypeScript (ESM) + Fastify 4 + `fastify-type-provider-zod` + Prisma + PostgreSQL.

| Comando (rodar dentro de `api/`) | Faz |
|---|---|
| `npm run start:dev` | dev server com watch (tsx) — nota: o script `dev:api` da raiz aponta pra `npm --prefix api run dev`, que **não existe** aqui; use `start:dev` |
| `npm run build` | `tsc` → `dist/` |
| `npm start` | roda `dist/api/src/server.js` (produção) |
| `npm test` | vitest — **372 testes** (ver §8) |
| `npm run lint` | ⚠️ **não funciona** — ver abaixo |

O script `lint` existe nos dois pacotes desde sempre e nunca rodou: `eslint@9` está
declarado, mas não há arquivo de config (`eslint.config.js`) em nenhum dos dois, nem o plugin de
TypeScript, e o `--ext` do script saiu do eslint 9. Deixado como está de propósito — fazer
funcionar é instalar dependência e encarar o passivo de uma vez, decisão de quem for mexer. Quem
guarda a qualidade aqui hoje são o `tsc` (no build) e os 372 testes.

## 2. Estrutura

```
src/
  app.ts             # Fastify, plugins, hook de auth, error handler, prefixos, /health
  server.ts          # start (env.PORT/HOST) + startNotificationJob()
  env.ts             # schema Zod das env vars (§5)
  types/fastify.d.ts # declara request.user
  lib/
    auth.ts          # assinar/verificar JWT
    prisma.ts        # client singleton
    email.ts         # Brevo
    routes.ts        # requireUser(), idParam, isoDate, notFound()  ← usado por toda rota
    zodError.ts      # reconhece erro de validação POR FORMA e vira frase
  jobs/
    notifications.ts # lembretes/push agendados — mudanças aqui só ADITIVAS
  modules/<nome>/
    <nome>.routes.ts   # HTTP: schema declarado + handler fino
    <nome>.service.ts  # regra de negócio + Prisma
```

Padrão: rota nunca chama `prisma` direto — sempre via `*.service.ts`. Módulos: `auth`, `categories`,
`tasks`, `week`, `completions`, `dashboard`, `push`, `notes`, `goals`, `study-timer`,
`integrations`.

### Como uma rota se parece

Toda rota **declara `schema`**; nada de `algumSchema.parse(request.body)` dentro de `try/catch`.
O Fastify valida antes do handler, `request.body` chega tipado, e o erro vira 400 num lugar só.

```ts
app.patch('/:id', {
  schema: { params: idParam, body: goalBody.partial() },
}, async (request, reply) => {
  const userId = requireUser(request, reply);
  if (!userId) return reply;
  return updateGoal(userId, request.params.id, request.body);
});
```

Recurso que não é do usuário: o **service** lança `notFound(...)`, e o código sai de um lugar só.

⚠️ **O error handler é registrado ANTES das rotas** (`app.ts`). Cada `app.register` cria um contexto
encapsulado que captura o handler vigente naquele instante — registrado depois, ele fica só na raiz
e nenhuma rota o usa. Isso já aconteceu, e o `ZodError` inteiro ia em JSON para a tela.

## 3. Auth

JWT access (curto) + refresh (`POST /auth/refresh`). Hook global em `app.ts` exige
`Authorization: Bearer <token>` em toda rota, com três saídas:

| Caminho | Quando |
|---|---|
| `PUBLIC_PATHS` | `/auth/login`, `/auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/refresh`, `/auth/verify-email-change`, `/health` |
| `TOKEN_PATHS` | `/calendar/:file` e `/widget` — autorizados por **token opaco** na própria URL, não por sessão (§6) |
| JWT | o resto |

O hook **não vai ao banco**: `sub` e `email` vêm assinados no token. Um token de serviço do MCP
(que não é JWT) é resolvido depois, só quando a verificação de assinatura falha — assim o caminho
normal do app não paga nada. Escopo `read` recusa qualquer método que não seja `GET`.

Erro padrão em toda a API: `{statusCode, message}`.

**Login valida à mão, de propósito.** Com `schema` declarado, o Fastify responderia 400 "email
inválido" antes do handler, contando a quem está adivinhando que aquele endereço nem tem formato de
email. Credencial errada é 401, sempre.

## 4. Rotas

| Prefixo | Endpoints | Notas |
|---|---|---|
| `/auth` | POST register, login, refresh, resend-verification, forgot-password, reset-password, change-password, cancel-email-change · GET me, verify-email, verify-email-change · PATCH profile · DELETE account | login 5/min; demais fluxos de email 10/min |
| `/categories` | GET /, POST /, PATCH /:id, DELETE /:id | `color` tem de ser hex |
| `/tasks` | GET /, POST /, PATCH /:id, DELETE /:id, DELETE /scheduled/past, POST /:id/extra-days, PUT /:taskId/steps/:stepId/completion | **`GET /` não devolve feriado** (`includeExternal: false`): a Agenda lista o que a pessoa criou. A SEMANA recebe tudo, pelo mesmo `listTasks` sem a opção. `DELETE /:id?scope=one\|forward\|all&date=` — sem `scope`, segue "de hoje em diante" |
| `/week` | GET /?weekStart= · **?from=&to=** | `from`/`to` servem qualquer faixa num request (teto 400 dias). Devolve ocorrências **puladas** também, com `skipped: true` |
| `/completions` | PUT /, PATCH / | upsert de done/skipped por (taskId, date) |
| `/goals` | GET /?weekStart= , GET /summary, POST /, PATCH /:id, DELETE /:id, PUT /:id/progress | `weekStart` é obrigatório |
| `/notes` | GET /, PUT / | 1 nota por (userId, date) |
| `/push` | GET /public-key, POST /subscribe, DELETE /subscribe, PATCH /timezone | VAPID; nova subscription remove as antigas do mesmo usuário |
| `/dashboard` | GET /?start= · **GET /item/:taskId** | `/item` é streak + mapa do ano de UMA rotina (F7); fora do `/dashboard` porque expande um ano |
| `/agendas` | GET/POST /, GET/PATCH/DELETE /:id, GET /:id/members, PATCH/DELETE /:id/members/:userId, PATCH /:id/me, POST /:id/leave, GET/POST/DELETE /:id/invite, GET /:id/atividade | membro vê; **admin** gerencia. Não-membro: **404**. Apagar conta repassa os itens de agenda (`prepararExclusaoDeConta`) |
| `/convites` | GET /:codigo (**público**, prévia), POST /:codigo/aceitar | entra como `VIEW`; rate limit por IP |
| `/study-timer` | GET/POST/PATCH/DELETE /session, POST /session/pause, /session/resume, GET /history | liberado por usuário; quem não tem recebe **404**, não 403 |
| `/integrations` | GET /, **GET /holidays/places**, **GET /holidays/cities/:uf**, PATCH /:kind | autenticado; liga/desliga e troca token (§6). `/places` são os 27 estados, lidos da `date-holidays`. `/cities/:uf` são os municípios daquele estado, da tabela derivada, cada um com `temFeriado` — por estado e não todos, que seriam 260 KB para escolher uma cidade |
| *(raiz, por token)* | GET /calendar/:token.ics, GET /widget?token= | **404** sem token válido (§6) |

## 5. Env vars (`api/.env`, ver `.env.example`)

`PORT`, `HOST`, `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN` (origem do front,
sem barra final), `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_EMAIL`, `BREVO_API_KEY`/
`BREVO_SENDER_EMAIL`/`BREVO_SENDER_NAME`, `APP_URL`, `TZ`, `STUDY_TIMER_ALLOWED_USER_IDS`.
Todas validadas em `src/env.ts` com default de dev.

⚠️ **`TZ` do processo tem de ser UTC, ou ao menos ≤ UTC.** O job de push agrupa por fuso de cada
`PushSubscription` e usa `Intl` para a hora local de cada um; o `TZ` do servidor só entra como
rótulo do `.ics`. Mas `todayISO()` usa a data **local do processo** — num servidor à frente de UTC,
"hoje" vira amanhã antes da hora. Render e Railway sobem em UTC por padrão: não mude.

## 6. Integrações (Etapa 4)

Toda integração **nasce desligada**. Enquanto estiver desligada não existe token, e a rota pública
responde **404** — não 403, não corpo vazio: de fora não deve dar nem para saber que há algo ali.
A tabela é `Integration` (`userId` + `kind`, `kind` ∈ `ics` | `widget` | `mcp` | `holidays`).

| Integração | O que é | Onde |
|---|---|---|
| `.ics` | Assinatura de calendário. **Um VEVENT por ocorrência, nunca RRULE** — o gerador consome `getWeekOccurrences` em vez de traduzir o motor. UID estável por (item, data). 7 opções, incluindo privacidade do título | `integrations/ics.service.ts` |
| Feriados | Offline, sem chave. Nacionais e estaduais vêm da `date-holidays`; os **municipais** de uma tabela derivada (§6.1). Cada feriado é uma `Task` comum `SCHEDULED` + `readOnly` — o motor não sabe que feriado existe. As opções guardam **`uf`/`ibge`** | `integrations/holidays.service.ts` |
| Widget | JSON pequeno de campos estáveis (opção `sharedAgendas`: agendas compartilhadas que entram), lido por Scriptable (iOS) ou KWGT (Android). Scripts em `../widgets/` | `integrations/widget.service.ts` |
| MCP | Token de serviço. Servidor **remoto** em `POST /mcp` (19 tools, qualquer IA com cabeçalho `Authorization`) e local em `../mcp/` (stdio). Aberto a todo usuário (§6.2) | `integrations/mcpRemote.routes.ts`, `../mcp/README.md` |

### 6.2 MCP aberto a todos: o que o token alcança

Qualquer usuário liga o MCP e gera o próprio token; ele só alcança a agenda **dele**. Como o token
passa por mãos de terceiros (IAs, conectores), a regra é: **o token abre a agenda, nunca a conta.**

| Defesa | Onde | Por quê |
|---|---|---|
| Token em hash (SHA-256) no banco; em claro só na resposta que o cria | `integrations.service.ts` (`hashToken`) | uma cópia do banco não pode virar chave de escrita. Token antigo em claro entra uma vez e é regravado como hash; **um hash apresentado como token nunca entra** |
| Escopo padrão `read`; escrever é escolha explícita | `DEFAULTS.mcp` | o seguro é o padrão |
| Só alcança `/week`, `/tasks`, `/completions`, `/categories`, `/goals`, `/notes` (e `/mcp`) | hook em `app.ts` (`SERVICE_PATHS`) | sem isto, um token de escrita vazado apagava a conta e religava integrações. Lista de **permitidos**: rota nova nasce fechada |
| Não apaga de vez nem em lote (`scope=all`, `/tasks/scheduled/past`), nem categoria, nem meta (REST). No MCP remoto, `weekly_delete_category` só apaga categoria **sem uso** | hook em `app.ts` | o que o MCP apaga é sempre recuperável; categoria em uso levaria os itens junto |
| **Só a conta de quem gerou o token.** Todo serviço filtra por `userId`; `assertOwnCategory` e `assertOwnTask` conferem os ids que a IA monta (categoria e tarefa de outra conta são 404) | `categories.service.ts`, `completions.service.ts`, `isolamento.test.ts` | a FK só exige que a linha exista, não de quem é: sem a conferência, um id alheio era gravado |
| Tetos: 50 categorias e 100 metas por conta via MCP; nota de 10.000 caracteres | `mcpRemote.routes.ts` | laço de IA não enche o banco |
| Mesmas validações do app (data, hora, tamanho, coerência da recorrência) | `mcpRemote.routes.ts` | o MCP aceitava o que o app recusa |
| Faixa de `weekly_get_week` com teto de 400 dias | `mcpRemote.routes.ts` | sem teto, um `to` no ano 9999 fazia o motor expandir milhões de dias e derrubava a API para todos |
| 120 chamadas/min **por token**; 30 tokens errados/min **por IP** | `mcpRemote.routes.ts` | o primeiro freia laço de IA ou token vazado; o segundo protege o Postgres de quem erra de propósito |

**O que continua em aberto, de propósito:** não há cota de itens por usuário; `request.ip` atrás de
proxy (Render) pode ser o IP do proxy, e aí o limite por IP vira global — ver `trustProxy` antes de
confiar nele; o token de `ics`/`widget` viaja na URL e acaba em log de servidor (é assim por
natureza do calendário). Desligar a integração apaga o token na hora.

### 6.1 A tabela de feriados municipais

`src/modules/integrations/data/` tem dois arquivos **gerados** — não os edite à mão. Para
refazê-los: `node scripts/gen-holidays.mjs` (baixa da rede; só você roda, não o build).

| Arquivo | O quê |
|---|---|
| `municipal.data.ts` | `{ '<ibge>': ['MM-DD|Nome'] }` — **3.828 municípios**, 8.065 datas |
| `municipios.data.ts` | os **5.570** do IBGE, para a tela de escolha |

**Por que uma tabela e não uma API.** Não existe API gratuita, sem chave, com o interior: a que
cobre os 5.571 deixa o interior nos planos pagos, e a `date-holidays` tem 6 municípios no país.
Mas feriado municipal é data FIXA, e isso foi **medido**: comparando 2024, 2025 e 2026 da base
aberta, 3.308 dos 3.826 municípios (86%) têm as mesmas datas nos três anos, e só 3 divergem por
completo. Então `MM-DD` vale para qualquer ano, sem rede e sem chave.

> **A armadilha, que quase passou.** A base guarda Sexta-feira Santa e Corpus Christi como
> feriado municipal, com a data daquele ano. Unir os três anos fixaria São Paulo com Paixão em
> 29/03 **e** 03/04, as duas erradas, todo ano. O gerador tira as móveis **por data** (as que
> caem num feriado da `date-holidays` naquele ano) e depois **por nome** (a base escreve
> "Corpus-Christi", "Corpus Crhisti"). Nada se perde: esses dias já vêm da biblioteca,
> calculados a partir da Páscoa certa. O teste `a cidade não traz data móvel fixada` é a tranca.

**O que isto não é.** Fonte oficial. A origem compila "diversas fontes públicas", não o Diário
Oficial de cada câmara, e cobre 69% dos municípios. A tela diz as duas coisas, na cidade, no
momento em que a pessoa escolhe — ver `PlacePicker`.

**Item `readOnly`** (hoje só feriado): sem lápis nem lixeira no front, fora do `/dashboard`, fora do
streak e fora do push. `/week` precisa devolver `readOnly` — aquele mapeamento reconstrói a task
campo a campo, e o que não estiver escrito lá some.

### 6.3 Agendas compartilhadas (Fases 0–5 feitas; migration **ainda não aplicada em produção**)

Spec: [`../docs/agendas-compartilhadas.md`](../docs/agendas-compartilhadas.md). Chão: `Agenda`, `AgendaMember`
(papel `VIEW`/`PARTICIPATE`/`EDIT_ALL`/`ADMIN`, `notify`), `AgendaInvite` (código em claro: só dá `VIEW` e se gira na
hora), `TaskAgenda` (item↔agendas, M:N), `AgendaLog`, e em `Task`: `inPersonal` (**a Pessoal não é uma linha**, é esta
coluna) e `archivedAt`. Migration `20261216120000_agendas_compartilhadas`, aditiva — `npx prisma migrate deploy`.

**Quem pode (único lugar: `modules/agendas/access.ts`).** Nenhum serviço compara papel à mão. Não-membro = **404**, nunca
403. `visibleTaskWhere` = `archivedAt null` e (`userId = eu` na Pessoal OU em agenda onde sou membro); `personalTaskWhere`
é o que Progresso, dashboard, streak, `.ics` e widget enxergam (Progresso é **só da Pessoal**).

**Itens.** Um item é uma linha; "em várias agendas" é só `TaskAgenda`. Editar/apagar vale para todas.
- `POST/PATCH /tasks` aceitam `agendaIds` e `inPersonal`; `GET /tasks` e `GET /week` aceitam `?agenda=personal|<id>`
  (sem ele: Todas). Resposta traz `createdBy`, `agendas`, `canEdit`, `canMark` (e `doneBy` na semana).
- **De quem é a marcação:** `Completion`/`StepCompletion`/`ExtraOccurrence` ficam sempre na linha do **criador**
  (`ownerId`), com `doneById`/`doneAt` — "concluído" vale para todos. "Ver" não marca (403).
- **Categoria e lembrete são da pessoa que criou**: outros membros veem `categoryId: null`, e edição deles não mexe nisso.
- **Apagar em agenda compartilhada é soft** (`archivedAt`); só o admin restaura (`POST /agendas/:id/itens/:taskId/restaurar`).
  Item só da Pessoal continua sendo apagado de verdade.
- Log (`itemLog.ts` → `agendaLog.service.ts`, só inserção, nunca categoria/lembrete): item.*, marcacao.*, meta.*, pessoa.*.
  `GET /agendas/:id/atividade` (+ `restauravel`) e `/atividade.csv` — só admin.

**Trazer itens.** `POST /agendas/:id/trazer` (`de`: `personal` ou id de outra agenda; `taskIds` ou `todos`) põe na agenda itens que a pessoa pode editar na origem (Participar: só os que ela criou; Editar tudo/Admin: todos; Ver: 403). Continua um item só.

**Metas.** `Goal.agendaId` (null = Pessoal). Meta de agenda: contador **único** na linha de quem criou, sem categoria
(o contador automático por categoria só existe na Pessoal). `GET /goals?agenda=`.

**MCP.** Alcança **todas** as agendas da pessoa; nunca `/agendas` nem `/convites` (convidar/permissões só no app).
`weekly_create_item` exige `agendaIds` (`"personal"` = Pessoal): sem ele **nada é criado** e a resposta manda perguntar.
`weekly_list_agendas`, filtro `agendaId` em semana/itens/metas; as ações entram no log como **via IA**.

**Push.** `jobs/sharedPush.ts` (aditivo): cada item de agenda vira uma cópia para cada outro membro com `notify`,
com lembrete padrão de 1 h (o lembrete do criador é pessoal).

**`.ics`.** Opção `sharedAgendas` (ids): só vale para agendas de que a pessoa ainda é membro.

## 7. Banco

`prisma/schema.prisma` é a fonte de verdade do modelo (ver [`../CLAUDE.md`](../CLAUDE.md) §3).
Migrations em `prisma/migrations/` — gerar com `npx prisma migrate dev`.

Exceção honesta: as duas migrations de dezembro/2026 foram escritas à mão, com
`prisma migrate diff --from-schema-datamodel`, porque o `DATABASE_URL` deste repo aponta para o
banco de **produção** e rodar `migrate dev` contra ele não era opção. A de categorias **renomeia**
duplicatas antes de criar o índice único, em vez de apagá-las: apagar levaria junto a cor e
deixaria Tasks e Goals sem categoria.

## 8. Testes

> **`npm test` checa tipo antes de rodar** (`pretest` → `npm run typecheck`).
> Não é zelo: o `vitest` NÃO checa tipo, e o `tsc` do build compilava os testes
> junto — então um erro de tipo só em teste passava batido aqui e derrubava o
> **deploy** no Render. Aconteceu uma vez (dez/2026, `b7b3d8e`).
>
> Daí os dois configs: `tsconfig.json` **exclui** `**/*.test.ts` e é o que o
> Render roda — antes disso, oito arquivos de teste iam para `dist/`, ou seja,
> para produção. `tsconfig.typecheck.json` inclui tudo e não emite nada.
`npm test` roda 372. Nenhum toca o banco.

| Arquivo | Protege |
|---|---|
| `modules/week/dates.test.ts` | aritmética de data ISO local, semana ISO, viradas de mês/ano |
| `modules/week/week.service.test.ts` | **o motor de recorrência** — o guard-rail mais importante do projeto |
| `modules/week/naturalInput.test.ts` | o parser de frase |
| `jobs/notifications.test.ts` | datas e fusos do push, com relógio fixo |
| `modules/integrations/ics.service.test.ts` | o `.ics` (o primeiro teste falha se alguém "otimizar" para RRULE) e os feriados |
| `modules/tasks/tasks.routes.test.ts` | que `GET /tasks` pede a lista **sem** o que veio de integração — o feriado é `Task` como qualquer outra, e sem o filtro volta calado para a Agenda |
| `modules/agendas/access.test.ts` | **agendas compartilhadas (Fase 0)**: a matriz de papéis inteira, não-membro = 404 (nunca 403), item da Pessoal invisível a outros membros, último admin, e a Atividade (só admin lê; só inserção; sem campo pessoal) |
| `modules/agendas/itens.test.ts`, `modules/goals/metasCompartilhadas.test.ts`, `jobs/sharedPush.test.ts` | **Fases 2–4**: criar/marcar/apagar/restaurar por papel, de quem é a marcação, metas compartilhadas, cópias de push |
| `isolamento.test.ts` | **a conta A não alcança nada da conta B** — 17 operações (marcar, editar, apagar, categoria, meta) com ids alheios, todas 404 e nenhuma grava |
| `app.routes.test.ts` | que toda rota registra, que validação é 400 com frase legível, e que `/calendar` e `/widget` são 404 |

`app.routes.test.ts` usa `app.inject()` com carga que o schema recusa: a resposta sai antes de
qualquer Prisma. Ele também força `DATABASE_URL` para um valor bobo **antes** de importar o app.

**Ao mexer em `shared/src/recurrence.ts`: rode `week.service.test.ts`.** Ao mexer em
`jobs/notifications.ts`: só mudanças aditivas, e rode `notifications.test.ts`.

## 9. Deploy

Render/Railway/Fly, sem container. Build `npm run build`, start `npm start`. Precisa de
`DATABASE_URL` apontando para um Postgres gerenciado e das env vars da §5 no painel do provedor
(não commitadas). `CORS_ORIGIN` aponta para o domínio publicado do `web/`. Deixe `TZ` em UTC (§5).

Migration pendente roda com `npx prisma migrate deploy`.
