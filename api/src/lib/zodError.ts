/**
 * Reconhecer um erro de validação e transformá-lo numa frase.
 *
 * `instanceof ZodError` **não serve aqui**, e isso custou um teste vermelho para
 * descobrir: o `fastify-type-provider-zod` valida com a cópia do Zod que ele
 * resolve (`zod/v3/types.js`), e `instanceof` compara identidade de classe entre
 * cópias de módulo. O erro chegava ao handler global, falhava no `instanceof`,
 * caía no ramo genérico — e o cliente recebia **o `ZodError` inteiro em JSON**
 * como mensagem, que é exatamente o que o B2 existia para acabar.
 *
 * Por forma, então: quem tem `issues` é um erro de validação, venha de onde vier.
 */

export type ZodIssueLike = { path?: (string | number)[]; message?: string };
export type ZodErrorLike = { issues: ZodIssueLike[] };

function hasIssues(value: unknown): value is ZodErrorLike {
  return (
    typeof value === 'object'
    && value !== null
    && Array.isArray((value as { issues?: unknown }).issues)
  );
}

/** O erro de validação por trás disto, ou `null` se não houver um. */
export function asZodError(error: unknown): ZodErrorLike | null {
  if (hasIssues(error)) return error;

  // O Fastify embrulha: às vezes em `cause`, às vezes em `validation`.
  const e = error as { cause?: unknown; validation?: unknown };
  if (hasIssues(e?.cause)) return e.cause;
  if (hasIssues(e?.validation)) return e.validation;

  return null;
}

/**
 * Uma frase legível a partir das `issues`.
 *
 * O que ia para a tela era o erro inteiro passado por `JSON.stringify`: `code`,
 * `validation`, `expected`, `received` e `path`. A pessoa lia isso.
 */
export function zodMessage(error: ZodErrorLike): string {
  const parts = error.issues.map((i) => {
    const msg = i.message ?? 'valor inválido';
    const path = (i.path ?? []).join('.');
    return path ? `${path}: ${msg}` : msg;
  });
  return parts.join('; ') || 'Dados inválidos';
}
