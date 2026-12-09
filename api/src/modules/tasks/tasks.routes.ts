import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { addExtraOccurrence, createTask, deletePastEvents, deleteTask, listTasks, updateTask } from './tasks.service.js';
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
  title: z.string().min(1),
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
  notes: z.string().optional(),
  recurrenceType: z.enum(['weekly', 'biweekly', 'monthly_date', 'monthly_weekday', 'yearly']).default('weekly'),
  biweeklyAnchor: isoDate.nullable().optional(),
  monthlyDay: z.number().int().min(1).max(31).nullable().optional(),
  monthlyWeekday: z.number().int().min(0).max(6).nullable().optional(),
  monthlyWeek: z.number().int().nullable().optional(),
  yearlyMonth: z.number().int().min(1).max(12).nullable().optional(),
  important: z.boolean().default(false),
  countdownDays: z.number().int().min(0).max(365).nullable().optional(),
  pausedUntil: isoDate.nullable().optional(),
  steps: z.array(z.object({ id: z.string().optional(), title: z.string().min(1) })).optional(),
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

const taskInputSchema = taskShape.superRefine(checkCoherence);
const taskPatchSchema = taskShape.partial().superRefine(checkCoherence);

/**
 * Uma frase legível a partir de um `ZodError`.
 *
 * O que ia para a tela antes era o `ZodError` inteiro passado por `String()`: um
 * bloco de JSON com `code`, `expected`, `received` e `path`. A pessoa lia isso.
 */
function zodMessage(error: z.ZodError): string {
  return error.issues
    .map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message))
    .join('; ');
}

const stepCompletionInputSchema = z.object({
  date: z.string().min(1),
  done: z.boolean(),
});

export const tasksRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) {
      return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    }

    const { type, includeDeleted } = request.query as { type?: string; includeDeleted?: string };
    const taskType = type === 'recurring' ? 'RECURRING' : type === 'scheduled' ? 'SCHEDULED' : undefined;
    return listTasks(userId, taskType, includeDeleted === 'true');
  });

  app.post('/', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) {
      return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    }

    try {
      const input = taskInputSchema.parse(request.body);
      // F4: data passada é permitida de propósito. Registrar depois ("fiz ontem",
      // "a consulta foi na terça") é caso de uso real; o que não acontece é agendar
      // lembrete para o passado, e isso o job de notificações já filtra sozinho.
      const task = await createTask(userId, input);
      return reply.code(201).send(task);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.code(400).send({ statusCode: 400, message: zodMessage(error) });
      }
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro ao criar tarefa' });
    }
  });

  app.patch('/:id', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) {
      return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    }

    try {
      const task = await updateTask(userId, (request.params as { id: string }).id, taskPatchSchema.parse(request.body));
      return reply.send(task);
    } catch (error) {
      // B6: corpo inválido é 400, não 404. Devolver "não encontrado" para um campo
      // mal formatado mandava o front caçar um id que existia.
      if (error instanceof z.ZodError) {
        return reply.code(400).send({ statusCode: 400, message: zodMessage(error) });
      }
      return reply.code(404).send({ statusCode: 404, message: error instanceof Error ? error.message : 'Erro ao atualizar tarefa' });
    }
  });

  // Rota estática antes de /:id — apaga em lote os eventos já passados.
  app.delete('/scheduled/past', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) {
      return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    }

    try {
      return reply.send(await deletePastEvents(userId));
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro ao apagar eventos passados' });
    }
  });

  app.delete('/:id', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) {
      return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    }

    try {
      // F11: o escopo vem do diálogo de três opções. Sem `scope`, continua o
      // comportamento antigo ("de hoje em diante"), para nenhum cliente velho quebrar.
      const { scope, date } = request.query as { scope?: string; date?: string };
      const parsed = scope === 'one' || scope === 'all' || scope === 'forward' ? scope : 'forward';
      const result = await deleteTask(userId, (request.params as { id: string }).id, parsed, date);
      return reply.send(result);
    } catch (error) {
      return reply.code(404).send({ statusCode: 404, message: error instanceof Error ? error.message : 'Erro ao apagar tarefa' });
    }
  });

  app.post('/:id/extra-days', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    try {
      const { date } = z.object({ date: z.string() }).parse(request.body);
      const result = await addExtraOccurrence(userId, (request.params as { id: string }).id, date);
      return reply.send(result);
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro ao adicionar ocorrência' });
    }
  });

  // Marca/desmarca uma etapa do checklist pra uma data específica. Quando isso completa
  // (ou desfaz) todas as etapas da task naquele dia, a ocorrência inteira é marcada/desmarcada
  // automaticamente via markCompletion — reaproveitando o mesmo caminho que já sincroniza
  // progresso de meta por categoria.
  app.put('/:taskId/steps/:stepId/completion', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    try {
      const { taskId, stepId } = request.params as { taskId: string; stepId: string };
      const { date, done } = stepCompletionInputSchema.parse(request.body);
      const result = await toggleStepCompletion(userId, taskId, stepId, date, done);
      return reply.send(result);
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro ao marcar etapa' });
    }
  });
};
