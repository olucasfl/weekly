/**
 * O que o hook de autenticação põe em cada request.
 *
 * Esta declaração vivia dentro de `plugins/authenticate.ts`, que não era importado
 * por ninguém — o hook real sempre esteve em `app.ts`. Apagar o plugin morto levaria
 * junto o tipo, então ele passou a morar sozinho, onde se vê que é só tipo.
 */
import 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    user?: { sub: string; email: string };
  }
}
