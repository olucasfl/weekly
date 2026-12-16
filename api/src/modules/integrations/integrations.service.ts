import crypto from 'node:crypto';
import { prisma } from '../../lib/prisma.js';

/**
 * As integrações da Etapa 4, e a regra que vale para todas: **nascem desligadas**.
 *
 * Enquanto o usuário não ligar, não existe token, e a rota pública correspondente
 * responde 404 — não 403, não um corpo vazio. De fora não deve dar nem para saber
 * que há algo naquele endereço.
 */
export type IntegrationKind = 'ics' | 'widget' | 'mcp' | 'holidays';

export const KINDS: IntegrationKind[] = ['ics', 'widget', 'mcp', 'holidays'];

/* ─── opções, com os padrões conservadores do plano ───────────────────────── */

export type IcsOptions = {
  /** `all` · `recurring` · `scheduled` · `categories` (com `categoryIds`) */
  scope: 'all' | 'recurring' | 'scheduled' | 'categories';
  categoryIds: string[];
  /** Quantas semanas para a frente e para trás entram no arquivo. */
  weeksAhead: 4 | 12 | 26;
  weeksBehind: 0 | 4 | 12;
  includePaused: boolean;
  includeHolidays: boolean;
  /** Item sem hora vira dia inteiro, em vez de um evento à meia-noite. */
  untimedAsAllDay: boolean;
  /** `title` · `category` · `fixed` — a URL é a credencial, então dá para esconder. */
  privacy: 'title' | 'category' | 'fixed';
  /** `VALARM` fica desligado: senão o lembrete toca duas vezes. */
  alarm: boolean;
  /** Ids de agendas compartilhadas cujos itens entram no calendário (além da Pessoal). Só vale para as que a pessoa ainda integra. */
  sharedAgendas?: string[];
};

export type HolidayOptions = {
  /** `national` · `national+optional` (pontos facultativos em categoria separada). */
  scope: 'national' | 'national+optional';
  /** `current` · `current+next` */
  years: 'current' | 'current+next';
  /**
   * A sigla do estado (`SP`, `BA`…). Com ela entram os feriados ESTADUAIS, que
   * são 1 a 5 por ano e que ninguém lembra de cadastrar à mão.
   */
  uf?: string | null;
  /**
   * O município. A `date-holidays` só tem dados municipais de duas cidades no
   * Brasil inteiro (São Paulo e Rio de Janeiro) — para as outras isto é só o
   * rótulo que a tela mostra, e os feriados entram até o nível estadual.
   */
  /**
   * O município, pelo código do IBGE. Substituiu o `city` de texto que ia para
   * a `date-holidays`: ela conhece 6 municípios, a tabela derivada conhece
   * 3.828. Um `city` guardado antes fica como JSON sem uso — ninguém o lê.
   */
  ibge?: number | null;
  /**
   * Se já perguntamos onde a pessoa mora. Fica aqui, e não no aparelho, para a
   * pergunta não voltar em cada celular ou navegador novo.
   */
  asked?: boolean;
};

export type McpOptions = { access: 'read' | 'readwrite' };

export type WidgetOptions = { sharedAgendas?: string[] };

export const DEFAULTS: Record<IntegrationKind, unknown> = {
  ics: {
    scope: 'all',
    categoryIds: [],
    weeksAhead: 12,
    weeksBehind: 0,
    includePaused: false,
    includeHolidays: false,
    untimedAsAllDay: true,
    privacy: 'title',
    alarm: false,
    sharedAgendas: [],
  } satisfies IcsOptions,
  /*
   * `current+next` e não `current`: o padrão antigo deixava a virada do ano
   * descoberta. Em dezembro, o próximo feriado que a pessoa vê na tela é 1º de
   * janeiro — do ANO SEGUINTE — e ele não existia. O dia aparecia vazio, sem
   * nada que explicasse por quê.
   *
   * O custo de incluir o ano seguinte são ~12 Tasks a mais; o custo de não
   * incluir é o recurso parecer quebrado justamente quando se olha para a
   * frente.
   */
  holidays: { scope: 'national', years: 'current+next' } satisfies HolidayOptions,
  mcp: { access: 'read' } satisfies McpOptions,
  widget: { sharedAgendas: [] } satisfies WidgetOptions,
};

/* ─── token ───────────────────────────────────────────────────────────────── */

/**
 * 32 bytes de aleatoriedade criptográfica em base64url — 43 caracteres sem nada
 * que precise de escape numa URL.
 *
 * Nada de dado do usuário entra aqui: o token é opaco de propósito, porque ele
 * viaja em URL de calendário, que acaba em log de servidor e em backup de celular.
 */
export function newToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * O token do MCP não fica no banco: fica o hash dele.
 *
 * `ics` e `widget` precisam devolver o endereço inteiro à tela, então o token
 * deles é guardado como está. O do MCP é mostrado UMA vez e nunca mais — não há
 * motivo para o banco guardá-lo. Quem lesse uma cópia do banco (backup, painel,
 * vazamento) teria, no `ics`, links de calendário; no MCP, uma chave de escrita
 * na agenda de todo mundo que o ligou.
 *
 * SHA-256 sem sal é suficiente aqui, e bcrypt seria errado: o token tem 256 bits
 * de aleatoriedade, então não há dicionário para atacar, e o hash precisa ser
 * determinístico para a busca por igualdade no índice único.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Um hash tem 64 hexadecimais; um token legítimo tem 43 de base64url. Nunca se confundem. */
const PARECE_HASH = /^[0-9a-f]{64}$/;

/* ─── leitura e escrita ───────────────────────────────────────────────────── */

export async function listIntegrations(userId: string) {
  const rows = await prisma.integration.findMany({ where: { userId } });
  return KINDS.map((kind) => {
    const row = rows.find((r) => r.kind === kind);
    return {
      kind,
      enabled: row?.enabled ?? false,
      // O token só sai inteiro para `ics` e `widget`, que são URLs que o usuário
      // precisa copiar. O do MCP é mostrado UMA vez, no momento de ligar.
      token: row?.enabled && (kind === 'ics' || kind === 'widget') ? row.token : null,
      hasToken: !!row?.token,
      lastUsedAt: row?.lastUsedAt ?? null,
      options: { ...(DEFAULTS[kind] as object), ...((row?.options as object) ?? {}) },
    };
  });
}

export async function setIntegration(
  userId: string,
  kind: IntegrationKind,
  patch: { enabled?: boolean; options?: unknown; rotate?: boolean },
) {
  const current = await prisma.integration.findUnique({
    where: { userId_kind: { userId, kind } },
  });

  const enabled = patch.enabled ?? current?.enabled ?? false;
  const needsToken = enabled && kind !== 'holidays';

  // Desligar APAGA o token: a rota volta a 404 e o link antigo morre no mesmo
  // instante. Guardar o token "para o caso de religar" seria guardar uma chave
  // que o usuário acabou de pedir para destruir.
  let token: string | null = current?.token ?? null;
  // O token em claro só existe nesta chamada, no instante em que é criado.
  let tokenEmClaro: string | null = null;
  if (!enabled) token = null;
  else if (patch.rotate || !token) {
    token = needsToken ? newToken() : null;
    if (token && kind === 'mcp') {
      tokenEmClaro = token;
      token = hashToken(token);
    }
  }

  const options = {
    ...(DEFAULTS[kind] as object),
    ...((current?.options as object) ?? {}),
    ...((patch.options as object) ?? {}),
  };

  const row = await prisma.integration.upsert({
    where: { userId_kind: { userId, kind } },
    create: { userId, kind, enabled, token, options },
    update: { enabled, token, options },
  });

  return {
    kind,
    enabled: row.enabled,
    // Ao ligar ou trocar, o token vai de volta inteiro — é a única hora em que o
    // do MCP aparece. Nas outras chamadas, o do MCP é `null`: o que está no banco
    // é o hash, e o hash nunca deve chegar à tela.
    token: row.enabled ? (kind === 'mcp' ? tokenEmClaro : row.token) : null,
    hasToken: !!row.token,
    lastUsedAt: row.lastUsedAt,
    options: row.options,
  };
}

/**
 * Resolve um token opaco para o dono dele.
 *
 * Devolve `null` tanto para token inexistente quanto para integração desligada —
 * quem chama transforma os dois no mesmo 404, para o endpoint não virar um oráculo
 * de "este token já existiu".
 */
export async function resolveToken(kind: IntegrationKind, token: string) {
  if (!token || token.length < 20) return null;

  let row = await prisma.integration.findUnique({
    where: { token: kind === 'mcp' ? hashToken(token) : token },
  });

  /*
   * Token do MCP criado antes do hash: ainda está em claro no banco. Aceita uma
   * vez e já regrava como hash, então quem tem a conexão feita (no Claude, no
   * Muse) não precisa gerar outro. O desvio é fechado a quem apresenta um HASH
   * como se fosse token — senão uma cópia do banco bastaria para entrar.
   */
  if (!row && kind === 'mcp' && !PARECE_HASH.test(token)) {
    const antigo = await prisma.integration.findUnique({ where: { token } });
    if (antigo && antigo.kind === 'mcp' && antigo.enabled) {
      row = await prisma.integration.update({
        where: { id: antigo.id },
        data: { token: hashToken(token) },
      });
    }
  }

  if (!row || row.kind !== kind || !row.enabled) return null;
  // Registra o acesso para a tela poder mostrar "visto pela última vez em…". Sem
  // await: um calendário lento não deve segurar a resposta.
  void prisma.integration.update({
    where: { id: row.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => {});
  return row;
}
