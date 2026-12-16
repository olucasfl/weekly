import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { idParam, requireUser } from '../../lib/routes.js';
import { addExtraOccurrence, createTask, deletePastEvents, deleteTask, listTasks, updateTask } from './tasks.service.js';
import { listAgendas } from '../agendas/agendas.service.js';
import { toggleStepCompletion } from '../completions/completions.service.js';

// B7: formato e coerência, não só tipo.
//
// Antes bastava ser `string` e `number`: dava para gravar `date: "amanhã"`,
// `startTime: "7"` ou uma rotina `monthly_date` SEM `monthlyDay` — que o motor
// aceita e simplesmente nunca expande. A rotina existia na lista e não aparecia em
// dia nenhum, sem erro em lugar nenhum.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

const isoDate = z.string().regex(ISO_DATE, 'Data deve ser YYYY-MM-DD');
const hhmm = z.string().regex(HH_MM, 'Hora deve ser HH:MM');

const taskShape = z.object({
  title: z.string().min(1).max(200, 'Título muito longo (máx. 200 caracteres)'),
  type: z.enum(['RECURRING', 'SCHEDULED']),
  weekdays: z.array(z.number().int().min(0).max(6)).default([]),
  date: isoDate.optional(),
  endDate: isoDate.nullable().optional(),
  startTime: hhmm,
  endTime: z.union([hhmm, z.literal('')]).optional(),
  reminder: z.boolean().default(true),
  reminderMin: z.number().int().default(60),
  categoryId: z.string().nullable().optional(),
  active: z.boolean().default(true),
  notes: z.string().max(4000, 'Anotação muito longa (máx. 4000 caracteres)').optional(),
  recurrenceType: z.enum(['weekly', 'biweekly', 'monthly_date', 'monthly_weekday', 'yearly']).default('weekly'),
  biweeklyAnchor: isoDate.nullable().optional(),
  monthlyDay: z.number().int().min(1).max(31).nullable().optional(),
  monthlyWeekday: z.number().int().min(0).max(6).nullable().optional(),
  monthlyWeek: z.number().int().nullable().optional(),
  yearlyMonth: z.number().int().min(1).max(12).nullable().optional(),
  important: z.boolean().default(false),
  countdownDays: z.number().int().min(0).max(365).nullable().optional(),
  pausedUntil: isoDate.nullable().optional(),
  steps: z.array(z.object({ id: z.string().optional(), title: z.string().min(1).max(200) })).max(50, 'Etapas demais (máx. 50)').optional(),
  // Onde o item mora: Pessoal (`inPersonal`, padrão) e/ou agendas compartilhadas.
  agendaIds: z.array(z.string().min(1)).max(10).optional(),
  inPersonal: z.boolean().optional(),
});

type TaskShape = Partial<z.infer<typeof taskShape>>;

/**
 * Cada recorrência exige os campos que ela própria usa.
 *
 * Sem isto o item é salvo e some: o motor pede `monthlyDay`, recebe `null` e não
 * expande nada — a rotina fica na lista e não aparece em dia nenhum, sem erro.
 *
 * Roda tanto no POST (objeto inteiro) quanto no PATCH (parcial). No parcial só
 * cobra o que dá para saber: quem não mandou `recurrenceType` não é cobrado pelos
 * campos dele.
 */
function checkCoherence(v: TaskShape, ctx: z.RefinementCtx) {
  const need = (path: string, ok: boolean, message: string) => {
    if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  };

  if (v.type === 'SCHEDULED') {
    need('date', !!v.date, 'Evento precisa de uma data');
    if (v.date && v.endDate) {
      need('endDate', v.endDate >= v.date, 'O fim não pode ser antes do começo');
    }
  } else if (v.type === 'RECURRING') {
    switch (v.recurrenceType) {
      case 'weekly':
      case 'biweekly':
        need('weekdays', (v.weekdays?.length ?? 0) > 0, 'Escolha pelo menos um dia da semana');
        break;
      case 'monthly_date':
        need('monthlyDay', v.monthlyDay != null, 'Rotina mensal precisa do dia do mês');
        break;
      case 'monthly_weekday':
        need('monthlyWeekday', v.monthlyWeekday != null, 'Informe o dia da semana');
        // `-1` é "última do mês"; 1 a 5 são as ordinais.
        need('monthlyWeek', v.monthlyWeek === -1 || (v.monthlyWeek != null && v.monthlyWeek >= 1 && v.monthlyWeek <= 5),
          'Semana do mês deve ser de 1 a 5, ou -1 para a última');
        break;
      case 'yearly':
        need('monthlyDay', v.monthlyDay != null, 'Rotina anual precisa do dia');
        need('yearlyMonth', v.yearlyMonth != null, 'Rotina anual precisa do mês');
        break;
    }
  }

  if (v.endTime && v.startTime) {
    need('endTime', v.endTime >= v.startTime, 'O fim não pode ser antes do começo');
  }
}

export const taskInputSchema = taskShape.superRefine(checkCoherence);
export const taskPatchSchema = taskShape.partial().superRefine(checkCoherence);

export const tasksRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', {
    schema: {
      querystring: z.object({
        type: z.enum(['recurring', 'scheduled']).optional(),
        // Na URL é texto. `z.coerce.boolean()` NÃO serve aqui: ele devolve `true`
        // para qualquer string não vazia, `'false'` inclusive — o oposto do pedido.
        includeDeleted: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
        agenda: z.string().min(1).optional(),
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    const { type, includeDeleted } = request.query;
    const taskType = type === 'recurring' ? 'RECURRING' : type === 'scheduled' ? 'SCHEDULED' : undefined;
    return listTasks(userId, taskType, includeDeleted === true, { includeExternal: false, visibility: 'visible', agenda: request.query.agenda });
  });

  // As agendas da pessoa (id, nome, papel). Mora sob `/tasks` de propósito: o token do MCP
  // alcança `/tasks` mas NUNCA `/agendas` (pessoas e convite só no app), e a IA precisa
  // saber em quais agendas pode pôr um item. Só leitura, só o que ela mesma integra.
  app.get('/agendas', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const agendas = await listAgendas(userId);
    return [
      { id: 'personal', nome: 'Pessoal', papel: 'ADMIN' },
      ...agendas.map((a) => ({ id: a.id, nome: a.name, papel: a.role })),
    ];
  });

  app.post('/', { schema: { body: taskInputSchema } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    // F4: data passada é permitida de propósito. Registrar depois ("fiz ontem",
    // "a consulta foi na terça") é caso de uso real; o que não acontece é agendar
    // lembrete para o passado, e isso o job de notificações já filtra sozinho.
    return reply.code(201).send(await createTask(userId, request.body));
  });

  // B6: corpo inválido é 400, não 404 — e isso não depende mais de um try/catch
  // aqui dentro. O schema barra antes do handler e o handler global formata.
  app.patch('/:id', {
    schema: { params: idParam, body: taskPatchSchema },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return updateTask(userId, request.params.id, request.body);
  });

  // Rota estática antes de /:id — apaga em lote os eventos já passados.
  app.delete('/scheduled/past', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return deletePastEvents(userId);
  });

  app.delete('/:id', {
    schema: {
      params: idParam,
      querystring: z.object({
        // F11: o escopo vem do diálogo de três opções. Sem `scope`, continua o
        // comportamento antigo ("de hoje em diante"): nenhum cliente velho quebra.
        scope: z.enum(['one', 'all', 'forward']).default('forward'),
        date: isoDate.optional(),
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { scope, date } = request.query;
    return deleteTask(userId, request.params.id, scope, date);
  });

  app.post('/:id/extra-days', {
    schema: { params: idParam, body: z.object({ date: isoDate }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return addExtraOccurrence(userId, request.params.id, request.body.date);
  });

  // Marca/desmarca uma etapa do checklist pra uma data específica. Quando isso
  // completa (ou desfaz) todas as etapas da task naquele dia, a ocorrência inteira
  // é marcada/desmarcada automaticamente via markCompletion — reaproveitando o
  // mesmo caminho que já sincroniza progresso de meta por categoria.
  app.put('/:taskId/steps/:stepId/completion', {
    schema: {
      params: z.object({ taskId: z.string().min(1), stepId: z.string().min(1) }),
      body: z.object({ date: isoDate, done: z.boolean() }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { taskId, stepId } = request.params;
    const { date, done } = request.body;
    return toggleStepCompletion(userId, taskId, stepId, date, done);
  });
};
