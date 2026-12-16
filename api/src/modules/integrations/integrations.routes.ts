import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { env } from '../../env.js';
import {
  DEFAULTS, KINDS, listIntegrations, resolveToken, setIntegration,
  type HolidayOptions, type IcsOptions, type IntegrationKind,
} from './integrations.service.js';
import { buildIcs, collectForIcs } from './ics.service.js';
import { requireUser } from '../../lib/routes.js';
import { holidayCities, holidayPlaces, removeHolidays, syncHolidays } from './holidays.service.js';
import { buildWidgetPayload } from './widget.service.js';

const kindSchema = z.enum(['ics', 'widget', 'mcp', 'holidays']);

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  rotate: z.boolean().optional(),
  options: z.record(z.unknown()).optional(),
  /** Só para `holidays`: apagar também as categorias criadas ao desligar. */
  dropCategories: z.boolean().optional(),
}).default({});

/**
 * As rotas autenticadas das integrações: ligar, desligar, trocar o token e mexer
 * nas opções. As rotas **públicas por token** ficam em `publicIntegrationRoutes`,
 * registradas fora do hook de autenticação.
 */
export const integrationsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return listIntegrations(userId);
  });

  /**
   * Os lugares que a biblioteca de feriados conhece.
   *
   * Vem do servidor, e não de uma lista no front, porque quem decide o que
   * existe é a `date-holidays`. Uma lista duplicada na tela ofereceria estados
   * que o motor não reconhece, e a pessoa escolheria o seu para não receber nada.
   */
  app.get('/holidays/places', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return holidayPlaces();
  });

  /**
   * Os municípios de um estado. Por estado e não todos de uma vez: a lista
   * inteira são 260 KB para escolher uma cidade, e no celular isso se paga em
   * dado móvel. Cada item diz se tem feriado próprio na base — a tela precisa
   * poder avisar antes, em vez de a pessoa ligar e não ver nada acontecer.
   */
  app.get('/holidays/cities/:uf', {
    schema: { params: z.object({ uf: z.string().length(2) }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return holidayCities(request.params.uf.toUpperCase());
  });

  app.patch('/:kind', {
    schema: { params: z.object({ kind: kindSchema }), body: patchSchema },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    const kind: IntegrationKind = request.params.kind;
    const result = await setIntegration(userId, kind, request.body);

    // Feriado é a única integração que MEXE nos dados: ligar materializa as Tasks,
    // desligar as remove. As outras só abrem ou fecham um endereço.
    if (kind === 'holidays') {
      if (result.enabled) {
        const opts = result.options as HolidayOptions;
        const synced = await syncHolidays(userId, { ...DEFAULTS.holidays as HolidayOptions, ...opts });
        return reply.send({ ...result, synced });
      }
      const removed = await removeHolidays(userId, request.body.dropCategories ?? false);
      return reply.send({ ...result, removed });
    }

    return reply.send(result);
  });
};

/**
 * As rotas públicas, abertas só por token.
 *
 * Token ausente, desconhecido ou de integração desligada: **404**. Não 401, não
 * 403. De fora não deve dar nem para distinguir "token errado" de "não existe
 * nada aqui" — senão o endereço vira um oráculo para adivinhação.
 */
export const publicIntegrationRoutes: FastifyPluginAsyncZod = async (app) => {
  /** `GET /calendar/<token>.ics` */
  app.get('/calendar/:file', async (request, reply) => {
    const file = (request.params as { file: string }).file;
    const token = file.endsWith('.ics') ? file.slice(0, -4) : file;

    const row = await resolveToken('ics', token);
    if (!row) return reply.code(404).send({ statusCode: 404, message: 'Não encontrado' });

    const opts = { ...(DEFAULTS.ics as IcsOptions), ...(row.options as object) } as IcsOptions;
    const occurrences = await collectForIcs(row.userId, opts);
    const body = buildIcs(occurrences, opts, {
      tz: env.TZ || 'America/Sao_Paulo',
      origin: env.APP_URL.replace(/\/+$/, ''),
    });

    return reply
      .header('Content-Type', 'text/calendar; charset=utf-8')
      .header('Content-Disposition', 'inline; filename="weekly.ics"')
      // A URL é a credencial: nada disto pode ficar em cache compartilhado nem
      // acabar num índice de busca.
      .header('Cache-Control', 'private, max-age=600')
      .header('X-Robots-Tag', 'noindex, nofollow')
      .send(body);
  });

  /** `GET /widget?token=` */
  app.get('/widget', async (request, reply) => {
    const token = (request.query as { token?: string }).token ?? '';
    const row = await resolveToken('widget', token);
    if (!row) return reply.code(404).send({ statusCode: 404, message: 'Não encontrado' });

    return reply
      .header('Cache-Control', 'private, max-age=60')
      .header('X-Robots-Tag', 'noindex, nofollow')
      .send(await buildWidgetPayload(row.userId, undefined, undefined, ((row.options ?? {}) as { sharedAgendas?: string[] }).sharedAgendas ?? []));
  });
};

export const INTEGRATION_KINDS = KINDS;
