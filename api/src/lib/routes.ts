import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

/**
 * As peças comuns das rotas (B2).
 *
 * `fastify-type-provider-zod` já estava instalado e registrado em `app.ts`, mas
 * nenhuma rota declarava `schema` — o provider não fazia nada, e cada rota
 * repetia `algumSchema.parse(request.body)` dentro de um `try/catch` próprio,
 * cada um devolvendo um código diferente para o mesmo tipo de erro.
 *
 * Declarando `schema`, o Fastify valida antes de chamar o handler, o erro vira
 * 400 no handler global (ver `app.ts`), e `request.body` chega **tipado** — sem
 * os `as { id: string }` espalhados.
 */

/** O `:id` de uma rota de recurso. */
export const idParam = z.object({ id: z.string().min(1) });

/** Uma data ISO local, que é como toda data trafega neste projeto. */
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve ser YYYY-MM-DD');

/**
 * O id do usuário autenticado, ou `null` depois de já ter respondido 401.
 *
 * Sai de `request.user`, que o hook de `app.ts` preenche. O `if (!userId)` que
 * se repetia em toda rota continua existindo — o hook garante o valor, mas o
 * tipo é opcional, e mentir para o compilador com `!` esconderia o dia em que
 * alguém registrar uma rota fora do hook.
 */
export function requireUser(request: FastifyRequest, reply: FastifyReply): string | null {
  const userId = request.user?.sub;
  if (!userId) {
    reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    return null;
  }
  return userId;
}

/**
 * O erro que um service lança quando o recurso não é do usuário, ou não existe.
 *
 * Antes cada rota embrulhava a chamada num `try/catch` e chutava um código: a
 * mesma falha virava 400 em `goals`, 404 em `categories` e 404 em `tasks`.
 * Agora o service lança, e quem chama decide uma vez só.
 */
export function notFound(message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode: 404 });
}
