<!-- Status (dez/2026): Fases 0–5 implementadas na branch develop; migration ainda não aplicada em produção. -->
# Agendas compartilhadas — spec (rascunho para decidir)

> **Status: só planejamento.** Nada disto está implementado. Cada trecho marcado com **[DECIDIR]**
> espera resposta; o resto é proposta e pode mudar. Escrito em dez/2026.

## 1. O que é

Hoje o Weekly tem **uma agenda por pessoa**. Esta spec acrescenta **agendas compartilhadas**: a equipe
da igreja (6 pessoas), "nós dois" (casal), o que a pessoa quiser. Cada pessoa continua com **um
login só** — não existe trocar de conta. O que existem são **agendas dentro da conta**:

- **Pessoal** — sempre existe, é só da pessoa, **nunca** se apaga, não se sai dela e **não se convida
  ninguém para ela**. Tudo o que já existe hoje no app passa a se chamar Pessoal.
- **Compartilhadas** — a pessoa cria quantas quiser e convida por link.

### Decisões já tomadas (suas)

| # | Decisão |
|---|---|
| 1 | **Sem** visibilidade por item ("só eu", "ocupado"). Quem quer algo escondido põe só na Pessoal. |
| 2 | Um item pode estar em **várias agendas ao mesmo tempo** (Pessoal + Igreja, Namorada + Igreja…). |
| 3 | No app, escolher agendas é **rápido** (um toque, sem pergunta chata). No **MCP, sempre pergunta**. |
| 4 | Item compartilhado mostra **quem criou**. Marcar como concluído numa agenda compartilhada **vale para todos**. |
| 5 | Entrou pelo link = **só ver**. O admin (quem criou a agenda) libera mais. |
| 6 | Quem não tem conta abre o link, **cria a conta e cai direto na agenda do convite**. |
| 7 | Tela própria para criar, editar, convidar e gerenciar agendas, e uma aba de **Pessoas** por agenda. |
| 8 | **Metas** existem nas compartilhadas, com filtros. **Progresso** é só da Pessoal. |
| 9 | Seletor no topo: **Todas** (padrão) → toca e escolhe uma agenda → só aparece o dela. |

## 2. Como o usuário vê

### 2.1 Seletor no topo (Semana, Agenda, Metas)

```
┌─────────────────────────────────────────┐
│ Semana 51 · 14 – 20 de dez   [ Todas ▾ ]│
└─────────────────────────────────────────┘
```

Toque abre uma folha de baixo:

```
  ● Todas                          (padrão)
  ● Pessoal
  ● Equipe da igreja         6 pessoas
  ● Eu e Ana                 2 pessoas
  ─────────────────────────────
  ⚙ Gerenciar agendas
```

- Escolher uma agenda filtra **a tela inteira** (itens, metas). É filtro, não troca de conta.
- Em **Todas**, o item que está em duas agendas aparece **uma vez só**, com os dois pontinhos de cor
  (nunca duplicado).
- Cada agenda tem uma cor (a da agenda, escolhida pelo admin). A Pessoal tem a cor do app.
- **[DECIDIR]** O filtro volta para "Todas" toda vez que abre o app, ou lembra o último? Proposta:
  volta para Todas, **exceto** quando a pessoa chegou por um convite (aí abre na agenda do convite).

### 2.2 Criar um item — rápido

O formulário ganha uma linha de **etiquetas de agenda**, multi-seleção:

```
  Para:  [● Pessoal]  [○ Igreja]  [○ Eu e Ana]
```

Pré-seleção, para ninguém ter que escolher na maioria das vezes:

| Onde a pessoa está | Já vem marcado |
|---|---|
| Filtro em **Todas** | Pessoal |
| Filtro em **uma agenda** (ex.: Igreja) | só essa agenda |
| Criando por frase (`culto sáb 19h #igreja`) | as agendas citadas com `#` |

Os casos que você descreveu são só toques nas etiquetas: Pessoal; Eu e Ana; Igreja; Pessoal+Igreja;
Ana+Igreja. Nenhuma pergunta aparece sozinha. Precisa de pelo menos uma agenda marcada.
**Só aparecem as agendas em que a pessoa pode criar.**

### 2.3 Quem criou, e quem concluiu

- Todo item de agenda compartilhada mostra **quem criou** (iniciais coloridas + nome no detalhe).
- Marcou como feito → **feito para todos** daquela agenda. O detalhe mostra "Concluído por Ana, 10:32".
- Desfazer também vale para todos.

### 2.4 Tela "Agendas" (gerenciar)

Tela própria, não é aba da barra de baixo (a barra já tem 5 abas + o botão de criar). Entra por
**Gerenciar agendas** no seletor e por um cartão em **Perfil**.

```
  Agendas                              [+ Nova agenda]
  ┌──────────────────────────────────────────────┐
  │ ● Pessoal                    sempre existe   │
  ├──────────────────────────────────────────────┤
  │ ● Equipe da igreja   Admin · 6 pessoas     › │
  │ ● Eu e Ana           Admin · 2 pessoas     › │
  │ ● Jantar de sexta    Ver   · 9 pessoas     › │
  └──────────────────────────────────────────────┘
```

Dentro de uma agenda compartilhada, três abas:

| Aba | O que tem |
|---|---|
| **Geral** | Nome, cor, descrição. Para admin: apagar a agenda. Para os outros: **Sair da agenda** |
| **Pessoas** | Lista com quem criou a agenda (admin), papel de cada um, e (admin) mudar papel / remover |
| **Convite** | Link para copiar e compartilhar, gerar outro (o antigo morre), desligar o link |

A **Pessoal** não tem Pessoas nem Convite, e não tem "Sair" nem "Apagar".

### 2.5 Convite por link

1. A pessoa abre `…/convite/<código>`.
2. **Sem login**: vê o nome da agenda e quem convidou (nunca a lista de membros) e dois botões:
   **Criar conta** e **Já tenho conta**.
3. Depois de criar a conta (e confirmar o e-mail — o app já exige isso) ou entrar, o convite é
   aceito e ela é levada **direto para a agenda do convite**, com o filtro nela.
4. A Pessoal existe, vazia, e a pessoa troca para ela quando quiser.
5. Entra como **Ver**. O admin aparece com aviso "Fulano entrou" e pode dar mais permissão.

O código do convite fica guardado no aparelho durante o cadastro e a verificação de e-mail, senão a
pessoa se perde no meio. **[DECIDIR]** o link entra direto, ou o admin precisa aprovar cada pessoa
antes? (Proposta: entra direto como "Ver"; o admin remove quem não quiser. Menos fricção, e "Ver" já
limita o estrago.)

### 2.6 Papéis

O admin dá papéis; quem entra pelo link começa em **Ver**.

| Papel | Ver | Marcar concluído | Criar itens | Editar/apagar | Convidar e gerenciar |
|---|:-:|:-:|:-:|---|:-:|
| **Ver** | ✓ | — | — | — | — |
| **Participar** | ✓ | ✓ | ✓ | só os que ele criou | — |
| **Editar tudo** | ✓ | ✓ | ✓ | todos da agenda | — |
| **Admin** | ✓ | ✓ | ✓ | todos | ✓ (pessoas, convite, apagar agenda) |

**Editar e apagar valem para todas as agendas do item.** É um item só (ver §3.1):
- quem tem permissão e **edita** → muda em todas as agendas onde ele está;
- quem tem permissão e **apaga** → some de todas, inclusive da Pessoal de quem criou;
- em item de agenda compartilhada, **apagar nunca é definitivo**: o item fica guardado e o admin
  consegue **restaurar** pela Atividade (§2.9). "Apagar só este dia" também vale para todos.
- Tirar um item de **uma** agenda (sem apagar) ou pô-lo em outra: quem pode editar o item, só entre
  agendas onde tem pelo menos Participar. Estar ou não na **Pessoal** de quem criou só o criador muda.

- Quem cria a agenda é Admin. Pode haver mais de um admin (na "Eu e Ana", os dois).
- O último admin não pode sair nem se rebaixar sem passar o cargo.
- **[DECIDIR]** "Ver" marca concluído? Proposta: **não** (você disse "apenas ver"). Pode virar uma
  chave por pessoa depois.

### 2.7 Metas

- Uma meta pertence a **uma** agenda: Pessoal ou uma compartilhada.
- Na aba Metas o seletor do topo filtra. Em **Todas**, as metas aparecem **agrupadas por agenda**,
  cada grupo com a cor e o nome ("Pessoal", "Equipe da igreja"…).
- Meta compartilhada: **um contador só para a agenda**, quem tem papel Participar ou mais mexe nele, e
  aparece quem foi o último a contar.
- A contagem automática por categoria (riscar item da categoria conta +1) continua **só nas metas
  Pessoais**. **[DECIDIR]** serve assim na v1? (Categorias são pessoais — ver §3.3.)

### 2.8 Progresso

Só da **Pessoal** (o que está em Pessoal, inclusive os itens que também estão numa compartilhada).
Sem seletor de agenda nessa tela. Se a Pessoal não tem nenhum item:

> **Adicione algo na sua agenda pessoal para ver seu progresso**

### 2.9 Atividade (log) — só o admin vê

Aba **Atividade** dentro de cada agenda compartilhada, **visível só para Admin**. Uma linha do tempo
de quem fez o quê, agrupada por dia:

```
  Hoje
  14:32  Pedro editou "Ensaio sábado"        horário 19:00 → 19:30
  11:05  Ana concluiu "Comprar velas"
  09:40  Lucas deu "Editar tudo" para Pedro
  Ontem
  18:12  Maria apagou "Reunião de jovens"            [ Restaurar ]
  17:50  Maria entrou pelo link                      (Ver)
  15:02  Ana (via IA) criou "Culto domingo"
```

- Filtros: **pessoa**, **tipo** (itens, concluídos, pessoas, metas, convite) e **período**.
- **Restaurar**: item apagado volta para todas as agendas onde estava (ver §2.6).
- Marca **"via IA"** quando a ação veio do MCP — é a IA da pessoa escrevendo, e o admin precisa saber.
- O log **não se edita nem se apaga** (nem o admin). Guardado por 12 meses.

O que entra no log:

| Grupo | Ações |
|---|---|
| Itens | criou · editou (campo: antes → depois) · apagou · restaurou · mudou de agenda |
| Marcações | concluiu · desfez · pulou |
| Metas | criou · editou · mudou a contagem · apagou |
| Pessoas | entrou pelo link · mudou papel · removeu · saiu |
| Agenda | renomeou · mudou cor · gerou/desligou o convite |

**Privacidade do log.** Item que está na Igreja **e** na Pessoal de alguém: o log da Igreja guarda só o
que é da Igreja (título, data, hora, notas). **Nunca** a categoria nem o lembrete pessoal do criador. Item
que está só na Pessoal de alguém nunca vai para log nenhum.

## 3. Modelo de dados

### 3.1 Princípio: a Pessoal **não é uma linha de tabela**

Se a Pessoal fosse uma `Agenda` de verdade, teria de existir uma por usuário (backfill de todo mundo)
e teria de ter regras para "não apagar, não convidar". Sendo **implícita**, essas regras valem
sozinhas, e **nenhum dado existente muda**:

```
Task.userId        → quem criou (continua como hoje)
Task.inPersonal    → boolean, default true   (todo item atual fica true)
TaskAgenda         → (taskId, agendaId)      (item ↔ agendas compartilhadas, muitos-para-muitos)
```

Um item é **visível** para a pessoa X se:
`(task.userId = X e task.inPersonal)` **ou** o item está numa agenda em que X é membro.

### 3.2 Tabelas novas

| Tabela | Campos | Nota |
|---|---|---|
| `Agenda` | id, name, color, description, createdById | só compartilhadas |
| `AgendaMember` | agendaId, userId, role (`VIEW`\|`PARTICIPATE`\|`EDIT_ALL`\|`ADMIN`), notify, joinedAt | `@@unique(agendaId, userId)` |
| `AgendaInvite` | agendaId, code, enabled, createdAt, expiresAt? | código em claro (o admin precisa reabrir e copiar o link; só dá "Ver" e se gira na hora); gerar outro mata o anterior |
| `AgendaLog` | id, agendaId, actorId, actorName (cópia), via (`app`\|`mcp`), action, taskId?, goalId?, targetUserId?, summary, changes (JSON antes/depois), createdAt | **só inserção**: nenhuma rota edita ou apaga; sobrevive à conta de quem agiu (por isso `actorName`) |
| `TaskAgenda` | taskId, agendaId | `@@unique(taskId, agendaId)`; cascade ao apagar agenda |

Colunas novas: `Task.inPersonal` (default `true`), `Goal.agendaId` (nulo = Pessoal), e em `Completion`
quem concluiu (`doneById`, `doneAt`).

### 3.3 Pontos delicados (precisam de cuidado na implementação)

1. **Concluído compartilhado.** Hoje `Completion` é por `(userId, taskId, date)`. Para item que está
   em alguma agenda compartilhada, o estado passa a ser **um só por `(taskId, date)`**: grava-se na
   linha do criador, com `doneById`. A leitura da semana passa a buscar por `taskId` dos itens
   visíveis, não por `userId`. Item **só** da Pessoal continua exatamente como é.
   *Consequência:* item Pessoal+Igreja concluído por Ana também fica concluído para você.
2. **Categorias são pessoais** (`@@unique(userId, name)`). Item compartilhado tem a categoria **do
   criador**; para os outros membros a API devolve `categoryId: null` — senão o nome e a cor de uma
   categoria sua vazariam. Na agenda compartilhada, a **cor da agenda** faz o papel da categoria.
3. **Metas compartilhadas** usam `GoalProgress` com chave do criador da meta (mesma ideia do item 1).
4. **Feriados** (integração) são itens da Pessoal; em "Todas" aparecem uma vez só.
5. **O motor de recorrência não muda** (`shared/src/recurrence.ts` é intocável). `loadWeek` só junta a
   lista de itens visíveis **antes** de expandir, e deduplica por `taskId:date` como já faz.
6. **Push** (`jobs/notifications.ts` só aceita mudança aditiva): o lembrete de item compartilhado vai
   para cada membro com `notify` ligado, por uma função **nova** ao lado da atual; o caminho de hoje
   não é tocado. O criador não recebe aviso do que ele mesmo criou.

### 3.4 Permissão num lugar só

Toda checagem passa por uma função central, `podeVer / podeMarcar / podeEditar / podeGerenciar(userId,
recurso)`. É o ponto mais perigoso da feature: **acabamos de provar que cada conta só alcança o que é
dela** (`isolamento.test.ts`), e compartilhar abre uma exceção controlada. A regra:

- Ninguém é membro sem convite aceito.
- Sem ser membro: 404, nunca 403 (nem revelar que a agenda existe).
- A Pessoal nunca entra em `AgendaMember`, então não há como convidar para ela — nem por engano.
- O teste de isolamento ganha uma segunda família: *não-membro não alcança*, *Ver não escreve*,
  *Participar não edita o dos outros*, *quem saiu perde acesso na hora*, *convite desligado não entra*.

### 3.5 Conta apagada

`Task.userId` continua apontando para quem criou, com `onDelete: Cascade`. Para os itens **ficarem**
quando o criador apaga a conta (decisão #5), o fluxo de apagar conta (Fase 1) **antes** repassa cada
item que está em alguma agenda compartilhada para o admin mais antigo daquela agenda, e o log guarda o
nome de quem criou (`actorName`). O que está só na Pessoal da pessoa some com ela, como hoje.

## 4. API (esboço)

| Rota | Quem |
|---|---|
| `GET/POST /agendas`, `PATCH/DELETE /agendas/:id` | membro / qualquer logado / admin |
| `GET /agendas/:id/members`, `PATCH/DELETE /agendas/:id/members/:userId` | membro / admin |
| `GET /agendas/:id/atividade?pessoa=&tipo=&de=&ate=` · `POST /agendas/:id/atividade/:logId/restaurar` | **admin** |
| `POST /agendas/:id/leave` | membro (menos o último admin) |
| `POST /agendas/:id/invite` (gera/gira), `DELETE …/invite` (desliga) | admin |
| `GET /convites/:codigo` (prévia, **público**), `POST /convites/:codigo/aceitar` | qualquer / logado |
| `/week`, `/tasks`, `/goals` ganham `?agenda=<id>\|pessoal` | filtro |
| `POST/PATCH /tasks` ganham `agendas: [ids]` e `inPersonal` | conforme papel |

Limites: 10 agendas criadas por pessoa, 30 membros por agenda, convite com rate limit por IP (a prévia
é pública), código longo e aleatório.

## 5. MCP — sempre pergunta

O que muda para a IA:

| Tool | Mudança |
|---|---|
| `weekly_list_agendas` **(nova)** | `{id, nome, papel, podeCriar}` + a Pessoal (`id: "pessoal"`). É a primeira coisa que ela chama |
| `weekly_create_item` | **`agendaIds` é obrigatório** (`["pessoal","<id>",…]`). Sem ele, **nada é criado**: volta a lista e a ordem de perguntar |
| `weekly_update_item` | aceita `agendaIds`; confere o papel de cada agenda |
| `weekly_get_week`, `weekly_list_items`, `weekly_list_goals` | filtro `agendaId`; cada item volta com `criadoPor` e `agendas` |
| `weekly_create_goal` | também exige a agenda |

Duas diferenças de propósito em relação ao que existe hoje:

1. Hoje o MCP **cria o item e depois pergunta** a categoria (para não perder o pedido). Em agenda
   compartilhada isso **não serve**: criar e depois perguntar já publicou para a equipe inteira.
   Aqui o servidor **recusa até a agenda ser dita**.
2. **Gerenciar pessoas, convites e papéis fica só no app.** O token abre a agenda, nunca a conta nem
   as pessoas. A IA não convida, não rebaixa, não remove.

**Decidido:** o link do MCP alcança **todas** as agendas da pessoa, sem restrição por link. O que limita a IA é o papel da pessoa em cada agenda (quem só vê, a IA também só vê) e o escopo "Só ler" / "Ler e escrever" que já existe.

## 6. O que NÃO entra (por enquanto)

- Itens "só eu / ocupado" dentro de agenda compartilhada (você descartou).
- Chat, comentários, anexos.
- Aprovação de pedidos para entrar (ver §2.5, em aberto).
- Categorias próprias da agenda compartilhada.
- `.ics` e widget por agenda (fase final).
- Tempo real: a tela atualiza ao voltar para o app e puxando para baixo; o push avisa o resto.

## 7. Fases

| Fase | Entrega | Visível? |
|---|---|---|
| **0 — Fundação (feita, na branch)** | Tabelas (inclusive `AgendaLog`), função central de permissão, função única `registrar()` do log, migration (nada muda para quem já usa), testes de isolamento | não |
| **1 — Agendas e pessoas** | Tela Agendas (criar/editar/apagar/sair), abas Geral · Pessoas · Convite · **Atividade** (já registra entradas, papéis e convite), fluxo do link com cadastro e redirecionamento | sim |
| **2 — Itens nas agendas** | Seletor do topo, etiquetas no formulário, Semana/Agenda com cores e filtro, "quem criou", concluído compartilhado, **log de itens e marcações + Restaurar** | sim |
| **3 — Metas e Progresso** | Metas compartilhadas agrupadas (com log), estado vazio do Progresso | sim |
| **4 — MCP e avisos** | Tools com agenda obrigatória, push para membros, mute por agenda | sim |
| **5 — Acabamento** | `.ics`/widget por agenda, exportar o log | sim |

A Fase 0 é onde se ganha ou perde a segurança. Eu **não começaria a 1 sem a 0 testada**.

Migration: `Task.inPersonal` entra com `default true`, então **todo item atual vira Pessoal sozinho**. Roda
com `npx prisma migrate deploy`, sem tocar nos dados.

## 8. Decisões fechadas e o que falta

| # | Pergunta | Decisão |
|---|---|---|
| 1 | Tela Agendas sem virar sexta aba (abre pelo seletor e pelo Perfil); aba "Agenda" vira **"Rotinas"** | **sim** |
| 2 | "Ver" marca concluído? | **não** |
| 3 | Link entra direto ou com aprovação? | **entra direto como Ver; o admin dá as permissões** |
| 4 | Filtro do topo ao abrir o app | **sempre volta para Todas** (exceto ao chegar por convite) |
| 5 | Quem sai da agenda ou apaga a conta: itens que criou | **ficam** |
| 6 | Meta compartilhada | **contador manual na v1; automático por categoria só na Pessoal** |
| 7 | Editar/apagar/mudar agenda de um item | **quem tem permissão faz, e vale para todas as agendas do item** (ver §2.6) |
| 13 | Log de atividade | **sim, só admin vê, tela própria, com Restaurar** (§2.9) |
| 8 | Push de item compartilhado | **ligado por padrão, com opção de desligar por agenda** |
| 9 | Papéis | **Ver, Participar, Editar tudo, Admin**; o último admin não sai sem passar o cargo |
| 10 | Categoria em item compartilhado | **pessoal; os outros não veem. Vale a cor da agenda** |
| 11 | MCP | **todas as agendas**; convidar e mudar permissão só no app |
| 12 | Limites (10 agendas por pessoa, 30 membros por agenda) | proposta mantida, sem objeção |

### Um detalhe para confirmar

Como apagar vale para todas, quem tem "Editar tudo" na Igreja pode apagar um item que **também está
na Pessoal de outra pessoa** — e ele some de lá. Está de acordo com o que você disse, e o log + o
**Restaurar** do admin são a rede. Se preferir que a Pessoal de quem criou seja intocável, é só dizer.

## 9. Próximo passo

Com isso, começa a **Fase 0** (tabelas + função central de permissão + testes de que quem não é
membro não alcança nada), sem nenhuma tela nova.
