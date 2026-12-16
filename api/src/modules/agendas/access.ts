/**
 * Quem pode o quê numa agenda compartilhada — **o único lugar** onde isto se decide.
 *
 * Spec: docs/agendas-compartilhadas.md. Até aqui toda checagem do app era "é do
 * `userId`?", e isso é o que o `isolamento.test.ts` garante. Compartilhar abre uma
 * exceção controlada, e uma exceção espalhada em vinte serviços vira vazamento.
 * Por isso: **nenhum serviço compara papel à mão**. Pergunta aqui.
 *
 * Duas regras que valem para tudo:
 *
 *  1. **Não-membro recebe 404, nunca 403.** Um 403 diz "a agenda existe, você é
 *     que não entra" — e isso já é informação. Só quem é membro (de qualquer
 *     papel) chega a ouvir "sem permissão".
 *  2. **A Pessoal não é agenda.** Não há linha para ela, então não há como convidar
 *     alguém para a Pessoal de outra pessoa, nem por engano. Um item está na
 *     Pessoal de quem o criou quando `inPersonal` é true — e só dessa pessoa.
 */
import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';

export type Role = 'VIEW' | 'PARTICIPATE' | 'EDIT_ALL' | 'ADMIN';

export const ROLES: readonly Role[] = ['VIEW', 'PARTICIPATE', 'EDIT_ALL', 'ADMIN'];

const RANK: Record<Role, number> = { VIEW: 0, PARTICIPATE: 1, EDIT_ALL: 2, ADMIN: 3 };

/** O que se pode querer fazer numa agenda (ou num item dela). */
export type Action =
  | 'view'       // ver itens, metas, pessoas
  | 'mark'       // marcar concluído / desfazer / pular
  | 'create'     // criar item ou meta na agenda
  | 'editOwn'    // editar ou apagar o que a própria pessoa criou
  | 'editAny'    // editar ou apagar o que outra pessoa criou
  | 'manage';    // pessoas, convite, editar/apagar a agenda, ver a Atividade

/** Papel mínimo para cada ação. */
const MINIMO: Record<Action, Role> = {
  view: 'VIEW',
  mark: 'PARTICIPATE',
  create: 'PARTICIPATE',
  editOwn: 'PARTICIPATE',
  editAny: 'EDIT_ALL',
  manage: 'ADMIN',
};

/** Pura e sem banco: dá para testar a matriz inteira. */
export function roleCan(role: Role | null | undefined, action: Action): boolean {
  if (!role) return false;
  return RANK[role] >= RANK[MINIMO[action]];
}

/** Erro de quem é membro mas não tem o papel. Só chega a quem já passou do 404. */
function semPermissao(message = 'Você não tem permissão para isso nesta agenda.') {
  return Object.assign(new Error(message), { statusCode: 403 });
}

/* ─── agendas ─────────────────────────────────────────────────────────────── */

/** O papel da pessoa na agenda, ou `null` se não for membro. */
export async function roleIn(userId: string, agendaId: string): Promise<Role | null> {
  const m = await prisma.agendaMember.findUnique({
    where: { agendaId_userId: { agendaId, userId } },
    select: { role: true },
  });
  return m?.role ?? null;
}

/** Sem ser membro: 404. É a porta de toda rota `/agendas/:id/...`. */
export async function requireMember(userId: string, agendaId: string): Promise<Role> {
  const role = await roleIn(userId, agendaId);
  if (!role) throw notFound('Agenda não encontrada');
  return role;
}

/** Membro com papel suficiente para a ação; senão 404 (não-membro) ou 403 (sem papel). */
export async function requireRole(userId: string, agendaId: string, action: Action): Promise<Role> {
  const role = await requireMember(userId, agendaId);
  if (!roleCan(role, action)) throw semPermissao();
  return role;
}

/** Os ids de todas as agendas compartilhadas da pessoa. */
export async function agendaIdsOf(userId: string): Promise<string[]> {
  const rows = await prisma.agendaMember.findMany({ where: { userId }, select: { agendaId: true } });
  return rows.map((r) => r.agendaId);
}

/**
 * Pôr um item (ou meta) em estas agendas: a pessoa tem de poder **criar** em cada uma.
 * Agenda que não é dela é 404 — e a checagem é de todas ANTES de gravar qualquer uma.
 */
export async function requireCanCreateIn(userId: string, agendaIds: string[]): Promise<void> {
  for (const id of new Set(agendaIds)) await requireRole(userId, id, 'create');
}

/* ─── itens ───────────────────────────────────────────────────────────────── */

/**
 * O filtro Prisma de "o que esta pessoa enxerga": o que é dela e está na Pessoal, mais
 * o que está em qualquer agenda da qual ela é membro. É **a** definição de visível —
 * `loadWeek`, `listTasks` e o MCP passam a usá-la nas fases seguintes.
 */
export function visibleTaskWhere(userId: string) {
  return {
    archivedAt: null,
    OR: [
      { userId, inPersonal: true },
      { agendas: { some: { agenda: { members: { some: { userId } } } } } },
    ],
  };
}

/** Só a Pessoal da pessoa: o que Progresso, streak, `.ics` e widget enxergam. */
export function personalTaskWhere(userId: string) {
  return { userId, inPersonal: true, archivedAt: null };
}

/** Um recorte só de uma agenda (a pessoa já tem de ser membro — confira antes). */
export function agendaTaskWhere(agendaId: string) {
  return { archivedAt: null, agendas: { some: { agendaId } } };
}

/**
 * O recorte pedido pelo seletor do topo: `undefined` = Todas, `'personal'` = só a
 * Pessoal, senão o id de uma agenda — e aí a pessoa tem de ser membro (404 se não).
 */
export async function taskScopeWhere(userId: string, agenda?: string) {
  if (!agenda) return visibleTaskWhere(userId);
  if (agenda === 'personal') return personalTaskWhere(userId);
  await requireMember(userId, agenda);
  return agendaTaskWhere(agenda);
}

/**
 * O que a pessoa pode fazer com cada item de uma LISTA (uma consulta de papéis só,
 * em vez de uma por item). Mesma regra de `itemAccess`.
 */
export async function capabilitiesFor(userId: string) {
  const meus = await prisma.agendaMember.findMany({ where: { userId }, select: { agendaId: true, role: true } });
  const papel = new Map(meus.map((m) => [m.agendaId, m.role as Role]));
  return (t: { userId: string; inPersonal: boolean; agendaIds: string[] }) => {
    const dono = t.userId === userId && t.inPersonal;
    const algum = (a: Action) => t.agendaIds.some((id) => roleCan(papel.get(id), a));
    return {
      canMark: dono || algum('mark'),
      canEdit: dono || algum(t.userId === userId ? 'editOwn' : 'editAny'),
    };
  };
}

export type ItemAccess = { canView: true; canMark: boolean; canEdit: boolean; isCreator: boolean; ownerId: string; agendaIds: string[]; inPersonal: boolean; title: string };

/**
 * O que a pessoa pode fazer com UM item, ou `null` se ela nem o enxerga (o chamador
 * responde 404).
 *
 * Como o item é um só e aparece em várias agendas, **vale o que qualquer uma delas
 * concede** — é o que "editou numa, editou em todas" pede:
 *  - quem criou e o item está na sua Pessoal: pode tudo (é dele);
 *  - senão, o melhor papel entre as agendas do item.
 * Quem criou mas só tem `VIEW` na única agenda do item (foi rebaixado) **não** edita.
 */
export async function itemAccess(userId: string, taskId: string): Promise<ItemAccess | null> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, ...visibleTaskWhere(userId) },
    select: {
      userId: true,
      inPersonal: true,
      title: true,
      agendas: { select: { agendaId: true, agenda: { select: { members: { where: { userId }, select: { role: true } } } } } },
    },
  });
  if (!task) return null;

  const isCreator = task.userId === userId;
  const ownedInPersonal = isCreator && task.inPersonal;
  const papeis = task.agendas.flatMap((ta) => ta.agenda.members.map((m) => m.role as Role));

  const some = (action: Action) => papeis.some((r) => roleCan(r, action));
  const canEdit = ownedInPersonal || some(isCreator ? 'editOwn' : 'editAny');

  return {
    canView: true,
    canMark: ownedInPersonal || some('mark'),
    canEdit,
    isCreator,
    ownerId: task.userId,
    agendaIds: task.agendas.map((ta) => ta.agendaId),
    inPersonal: task.inPersonal,
    title: task.title,
  };
}

/** Atalhos que respondem 404 / 403 do jeito certo. */
export async function requireItemView(userId: string, taskId: string): Promise<ItemAccess> {
  const a = await itemAccess(userId, taskId);
  if (!a) throw notFound('Tarefa não encontrada');
  return a;
}

export async function requireItemMark(userId: string, taskId: string): Promise<ItemAccess> {
  const a = await requireItemView(userId, taskId);
  if (!a.canMark) throw semPermissao('Você só pode ver este item.');
  return a;
}

export async function requireItemEdit(userId: string, taskId: string): Promise<ItemAccess> {
  const a = await requireItemView(userId, taskId);
  if (!a.canEdit) throw semPermissao('Você não pode editar este item.');
  return a;
}

/* ─── o último admin ──────────────────────────────────────────────────────── */

/**
 * A agenda precisa de pelo menos um admin: sem ele, ninguém convida, remove nem apaga,
 * e o log fica sem quem leia. Vale para **sair** e para **rebaixar**.
 */
export async function wouldLeaveWithoutAdmin(agendaId: string, userId: string): Promise<boolean> {
  const admins = await prisma.agendaMember.findMany({
    where: { agendaId, role: 'ADMIN' },
    select: { userId: true },
  });
  return admins.length === 1 && admins[0].userId === userId;
}
