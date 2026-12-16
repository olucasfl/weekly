/**
 * Fase 0 das agendas compartilhadas: a regra de quem alcança o quê, ANTES de existir
 * qualquer tela. O banco é simulado com três agendas e cinco pessoas.
 *
 *   Igreja  : ana (ADMIN), pedro (EDIT_ALL), maria (PARTICIPATE), joao (VIEW)
 *   Casal   : ana (ADMIN), bia  (ADMIN)
 *   Cofre   : ninguém é membro além de zeca (ADMIN) — a agenda que as outras não alcançam
 */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type M = { agendaId: string; userId: string; role: string };
const membros: M[] = [
  { agendaId: 'igreja', userId: 'ana', role: 'ADMIN' },
  { agendaId: 'igreja', userId: 'pedro', role: 'EDIT_ALL' },
  { agendaId: 'igreja', userId: 'maria', role: 'PARTICIPATE' },
  { agendaId: 'igreja', userId: 'joao', role: 'VIEW' },
  { agendaId: 'casal', userId: 'ana', role: 'ADMIN' },
  { agendaId: 'casal', userId: 'bia', role: 'ADMIN' },
  { agendaId: 'cofre', userId: 'zeca', role: 'ADMIN' },
];

type T = { id: string; userId: string; inPersonal: boolean; agendas: string[] };
const itens: T[] = [
  // da Ana, só na Igreja (não está na Pessoal dela)
  { id: 'ensaio', userId: 'ana', inPersonal: false, agendas: ['igreja'] },
  // da Ana, na Pessoal E na Igreja
  { id: 'culto', userId: 'ana', inPersonal: true, agendas: ['igreja'] },
  // da Maria, só na Igreja
  { id: 'velas', userId: 'maria', inPersonal: false, agendas: ['igreja'] },
  // só Pessoal da Ana
  { id: 'segredo', userId: 'ana', inPersonal: true, agendas: [] },
  // do Zeca, no Cofre
  { id: 'cofre-item', userId: 'zeca', inPersonal: false, agendas: ['cofre'] },
];

const logs: Record<string, unknown>[] = [];

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    agendaMember: {
      findUnique: vi.fn(async ({ where }: { where: { agendaId_userId: { agendaId: string; userId: string } } }) => {
        const { agendaId, userId } = where.agendaId_userId;
        return membros.find((m) => m.agendaId === agendaId && m.userId === userId) ?? null;
      }),
      findMany: vi.fn(async ({ where }: { where: { userId?: string; agendaId?: string; role?: string } }) =>
        membros.filter((m) =>
          (!where.userId || m.userId === where.userId)
          && (!where.agendaId || m.agendaId === where.agendaId)
          && (!where.role || m.role === where.role))),
    },
    task: {
      // Avalia exatamente o formato de `visibleTaskWhere`.
      findFirst: vi.fn(async ({ where }: { where: { id: string; OR: [{ userId: string }, unknown] } }) => {
        const u = where.OR[0].userId;
        const t = itens.find((x) => x.id === where.id);
        if (!t) return null;
        const visivel = (t.userId === u && t.inPersonal)
          || t.agendas.some((a) => membros.some((m) => m.agendaId === a && m.userId === u));
        if (!visivel) return null;
        return {
          userId: t.userId,
          inPersonal: t.inPersonal,
          agendas: t.agendas.map((a) => ({
            agenda: { members: membros.filter((m) => m.agendaId === a && m.userId === u).map((m) => ({ role: m.role })) },
          })),
        };
      }),
    },
    agendaLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { logs.push(data); return data; }),
      findMany: vi.fn(async () => logs),
    },
  },
}));

import {
  itemAccess, requireCanCreateIn, requireMember, requireRole, roleCan, roleIn,
  visibleTaskWhere, wouldLeaveWithoutAdmin, type Action, type Role,
} from './access.js';
import * as agendaLog from './agendaLog.service.js';

beforeEach(() => { logs.length = 0; });

describe('papéis: a matriz inteira', () => {
  const MATRIZ: Record<Role, Record<Action, boolean>> = {
    VIEW:        { view: true, mark: false, create: false, editOwn: false, editAny: false, manage: false },
    PARTICIPATE: { view: true, mark: true,  create: true,  editOwn: true,  editAny: false, manage: false },
    EDIT_ALL:    { view: true, mark: true,  create: true,  editOwn: true,  editAny: true,  manage: false },
    ADMIN:       { view: true, mark: true,  create: true,  editOwn: true,  editAny: true,  manage: true },
  };
  for (const [papel, acoes] of Object.entries(MATRIZ)) {
    for (const [acao, esperado] of Object.entries(acoes)) {
      it(`${papel} ${esperado ? 'pode' : 'NÃO pode'} ${acao}`, () => {
        expect(roleCan(papel as Role, acao as Action)).toBe(esperado);
      });
    }
  }
  it('sem papel (não-membro) não pode nada', () => {
    for (const a of ['view', 'mark', 'create', 'editOwn', 'editAny', 'manage'] as Action[]) {
      expect(roleCan(null, a)).toBe(false);
      expect(roleCan(undefined, a)).toBe(false);
    }
  });
});

describe('não-membro não alcança a agenda — e nem sabe que ela existe', () => {
  it('requireMember: 404, nunca 403', async () => {
    await expect(requireMember('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(requireMember('ana', 'cofre')).rejects.toMatchObject({ statusCode: 404 });
  });

  it.each(['view', 'mark', 'create', 'editOwn', 'editAny', 'manage'] as Action[])(
    'requireRole(%s) de quem não é membro é 404',
    async (acao) => {
      await expect(requireRole('bia', 'igreja', acao)).rejects.toMatchObject({ statusCode: 404 });
    },
  );

  it('agenda que não existe responde igual a agenda alheia', async () => {
    const alheia = await requireMember('bia', 'igreja').catch((e) => e);
    const inexistente = await requireMember('bia', 'nao-existe').catch((e) => e);
    expect(alheia.statusCode).toBe(inexistente.statusCode);
    expect(alheia.message).toBe(inexistente.message);
  });

  it('membro sem o papel: 403 (aí a agenda já é dele)', async () => {
    await expect(requireRole('joao', 'igreja', 'create')).rejects.toMatchObject({ statusCode: 403 });
    await expect(requireRole('maria', 'igreja', 'manage')).rejects.toMatchObject({ statusCode: 403 });
    await expect(requireRole('pedro', 'igreja', 'manage')).rejects.toMatchObject({ statusCode: 403 });
    await expect(requireRole('ana', 'igreja', 'manage')).resolves.toBe('ADMIN');
  });

  it('roleIn devolve o papel certo, ou null', async () => {
    expect(await roleIn('pedro', 'igreja')).toBe('EDIT_ALL');
    expect(await roleIn('pedro', 'casal')).toBeNull();
  });
});

describe('criar em agendas: tudo ou nada', () => {
  it('uma agenda alheia no meio derruba o pedido inteiro (404)', async () => {
    await expect(requireCanCreateIn('maria', ['igreja', 'casal'])).rejects.toMatchObject({ statusCode: 404 });
  });
  it('VIEW não cria', async () => {
    await expect(requireCanCreateIn('joao', ['igreja'])).rejects.toMatchObject({ statusCode: 403 });
  });
  it('PARTICIPATE cria', async () => {
    await expect(requireCanCreateIn('maria', ['igreja'])).resolves.toBeUndefined();
  });
});

describe('itens: quem enxerga e quem edita', () => {
  it('a Pessoal de alguém é invisível para os outros, mesmo membros da mesma agenda', async () => {
    expect(await itemAccess('pedro', 'segredo')).toBeNull();
    expect(await itemAccess('maria', 'segredo')).toBeNull();
    expect(await itemAccess('bia', 'segredo')).toBeNull();
  });

  it('item de agenda: membro vê, não-membro recebe null (→ 404)', async () => {
    expect(await itemAccess('joao', 'ensaio')).not.toBeNull();
    expect(await itemAccess('bia', 'ensaio')).toBeNull();
    expect(await itemAccess('ana', 'cofre-item')).toBeNull();
  });

  it('VIEW só vê: não marca, não edita', async () => {
    expect(await itemAccess('joao', 'ensaio')).toMatchObject({ canView: true, canMark: false, canEdit: false });
  });

  it('PARTICIPATE marca e edita só o que criou', async () => {
    expect(await itemAccess('maria', 'velas')).toMatchObject({ canMark: true, canEdit: true, isCreator: true });
    expect(await itemAccess('maria', 'ensaio')).toMatchObject({ canMark: true, canEdit: false, isCreator: false });
  });

  it('EDIT_ALL e ADMIN editam o dos outros', async () => {
    expect(await itemAccess('pedro', 'velas')).toMatchObject({ canEdit: true, isCreator: false });
    expect(await itemAccess('ana', 'velas')).toMatchObject({ canEdit: true });
  });

  it('quem criou e o item está na sua Pessoal edita sempre', async () => {
    expect(await itemAccess('ana', 'culto')).toMatchObject({ canMark: true, canEdit: true, isCreator: true });
  });

  it('o criador rebaixado a VIEW, com o item só na agenda, perde a edição', async () => {
    const m = membros.find((x) => x.userId === 'maria' && x.agendaId === 'igreja')!;
    m.role = 'VIEW';
    try {
      expect(await itemAccess('maria', 'velas')).toMatchObject({ canMark: false, canEdit: false });
    } finally { m.role = 'PARTICIPATE'; }
  });

  it('visibleTaskWhere: o que é dela na Pessoal OU numa agenda onde ela é membro', () => {
    expect(visibleTaskWhere('ana')).toEqual({
      archivedAt: null,
      OR: [
        { userId: 'ana', inPersonal: true },
        { agendas: { some: { agenda: { members: { some: { userId: 'ana' } } } } } },
      ],
    });
  });
});

describe('o último admin', () => {
  it('quem é o único admin não sai nem se rebaixa', async () => {
    expect(await wouldLeaveWithoutAdmin('cofre', 'zeca')).toBe(true);
    expect(await wouldLeaveWithoutAdmin('igreja', 'ana')).toBe(true);
  });
  it('com dois admins, qualquer um pode', async () => {
    expect(await wouldLeaveWithoutAdmin('casal', 'ana')).toBe(false);
    expect(await wouldLeaveWithoutAdmin('casal', 'bia')).toBe(false);
  });
  it('quem não é admin não muda a conta', async () => {
    expect(await wouldLeaveWithoutAdmin('igreja', 'maria')).toBe(false);
  });
});

describe('a Atividade', () => {
  it('só o admin lê; membro comum 403; estranho 404', async () => {
    await expect(agendaLog.listarAtividade('ana', 'igreja')).resolves.toBeTruthy();
    await expect(agendaLog.listarAtividade('pedro', 'igreja')).rejects.toMatchObject({ statusCode: 403 });
    await expect(agendaLog.listarAtividade('joao', 'igreja')).rejects.toMatchObject({ statusCode: 403 });
    await expect(agendaLog.listarAtividade('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('é só inserção: o módulo não exporta nada que edite ou apague', () => {
    expect(Object.keys(agendaLog).sort()).toEqual([
      'CAMPOS_PESSOAIS', 'exportarAtividadeCsv', 'listarAtividade', 'registrar', 'registrarEmVarias', 'semCamposPessoais',
    ]);
  });

  it('o CSV é só do admin e neutraliza fórmula de planilha', async () => {
    logs.push({ createdAt: new Date('2026-12-16T10:00:00Z'), actorName: '=HYPERLINK("x")', via: 'app', action: 'item.criado', summary: 'criou "Culto"', changes: null });
    await expect(agendaLog.exportarAtividadeCsv('pedro', 'igreja')).rejects.toMatchObject({ statusCode: 403 });
    const csv = await agendaLog.exportarAtividadeCsv('ana', 'igreja');
    expect(csv.split('\r\n')[0]).toBe('"quando","quem","via","acao","resumo","mudancas"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('o registro guarda o nome de quem agiu e se veio da IA', async () => {
    await agendaLog.registrar({
      agendaId: 'igreja', actor: { id: 'ana', name: 'Ana' }, via: 'mcp',
      action: 'item.criado', summary: 'Ana criou "Culto"', taskId: 'culto',
    });
    expect(logs[0]).toMatchObject({ actorId: 'ana', actorName: 'Ana', via: 'mcp', action: 'item.criado' });
  });

  it('categoria e lembrete pessoais NUNCA entram no log da agenda', async () => {
    await agendaLog.registrar({
      agendaId: 'igreja', actor: { id: 'ana', name: 'Ana' }, action: 'item.editado',
      summary: 'Ana editou "Culto"',
      changes: { startTime: { de: '19:00', para: '19:30' }, categoryId: { de: 'c1', para: 'c2' }, reminderMin: { de: 60, para: 10 } },
    });
    expect(logs[0].changes).toEqual({ startTime: { de: '19:00', para: '19:30' } });
  });

  it('mudança só de campo pessoal não gera `changes`', () => {
    expect(agendaLog.semCamposPessoais({ categoryId: { de: 'a', para: 'b' }, reminder: { de: true, para: false } })).toBeUndefined();
  });

  it('um item em várias agendas gera uma linha em cada, sem repetir agenda', async () => {
    await agendaLog.registrarEmVarias(['igreja', 'casal', 'igreja'], {
      actor: { id: 'ana', name: 'Ana' }, action: 'item.criado', summary: 'x',
    });
    expect(logs.map((l) => l.agendaId)).toEqual(['igreja', 'casal']);
  });
});
