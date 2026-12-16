import { enqueue, flush, queueSize, type Pending } from './outbox';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

let _getToken: (() => string | null) | null = null;
let _getRefreshToken: (() => string | null) | null = null;
let _setToken: ((token: string) => void) | null = null;
let _onUnauthorized: (() => void) | null = null;

let _refreshing: Promise<string | null> | null = null;

export function configureApi(
  getToken: () => string | null,
  onUnauthorized: () => void,
  getRefreshToken: () => string | null,
  setToken: (token: string) => void,
) {
  _getToken = getToken;
  _onUnauthorized = onUnauthorized;
  _getRefreshToken = getRefreshToken;
  _setToken = setToken;
}

async function tryRefresh(): Promise<string | null> {
  if (_refreshing) return _refreshing;
  _refreshing = (async () => {
    const refreshToken = _getRefreshToken?.();
    if (!refreshToken) return null;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json() as { accessToken: string };
      _setToken?.(data.accessToken);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      _refreshing = null;
    }
  })();
  return _refreshing;
}

// Rotas públicas do backend (espelha PUBLIC_PATHS em api/src/app.ts): um 401 aqui é
// credencial/link errado, não sessão vencida — tentar refresh não faria sentido. O resto
// de /auth/* (me, profile, change-password, account…) é autenticado e PRECISA do refresh:
// checar só o prefixo "/auth/" deixava essas rotas sem renovação e elas quebravam sozinhas
// 15 min depois do login.
const PUBLIC_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/verify-email',
  '/auth/verify-email-change',
  '/auth/resend-verification',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

function buildHeaders(token: string | null, init?: RequestInit) {
  return {
    // Só com corpo: o Fastify recusa `Content-Type: application/json` com corpo vazio
    // (400), e é o caso de ligar o convite, aceitar, sair da agenda, restaurar…
    ...(init?.body !== undefined && init?.body !== null ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init?.headers ?? {}),
  };
}

/**
 * Enfileira a chamada se ela for uma marcação; devolve o que a UI espera de volta.
 *
 * Devolver um objeto em vez de lançar é o que faz o React Query tratar como
 * sucesso — e é verdade: a marcação **vai** acontecer. A tela já mostra o estado
 * novo (optimistic update), e a fila garante o resto.
 */
function queueIfCompletion(path: string, method: string, body: BodyInit | null | undefined): unknown | null {
  const base = path.split('?')[0];
  if (base !== '/completions' || typeof body !== 'string') return null;

  let parsed: { taskId?: string; date?: string };
  try { parsed = JSON.parse(body) as typeof parsed; } catch { return null; }
  if (!parsed.taskId || !parsed.date) return null;

  enqueue({ key: `${base}:${parsed.taskId}:${parsed.date}`, path, method, body });
  return { queued: true, ...parsed };
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();

  if (!navigator.onLine && method !== 'GET') {
    /*
     * P4: marcar feito offline entra numa fila em vez de ser recusado.
     *
     * O caso é concreto: academia no subsolo, sem sinal. Antes a marcação se
     * perdia, e com ela a sequência. Só marcações entram na fila — marcar é
     * idempotente, criar não é, e uma fila de criações rodando depois duplicaria
     * itens que a pessoa já recriou à mão.
     */
    const queued = queueIfCompletion(path, method, init?.body);
    if (queued) return queued as T;

    throw new Error('Você está offline. Conecte-se à internet para fazer alterações.');
  }

  const token = _getToken?.() ?? null;
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: buildHeaders(token, init),
  });

  if (res.status === 401 && !PUBLIC_PATHS.has(path.split('?')[0])) {
    const newToken = await tryRefresh();
    if (newToken) {
      const retry = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: buildHeaders(newToken, init),
      });
      if (retry.status === 401) {
        _onUnauthorized?.();
        throw new Error('Sessão expirada');
      }
      if (!retry.ok) {
        const body = await retry.json().catch(() => ({}));
        throw new Error((body as { message?: string }).message ?? 'Erro na requisição');
      }
      const text = await retry.text();
      return (text ? JSON.parse(text) : undefined) as T;
    }
    _onUnauthorized?.();
    throw new Error('Sessão expirada');
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { message?: string; code?: string };
    const err = new Error(body.message ?? 'Erro na requisição') as Error & { code?: string };
    if (body.code) err.code = body.code;
    throw err;
  }

  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Baixa um recurso de texto (CSV) com a sessão; tenta renovar o token uma vez. */
export async function apiText(path: string): Promise<string> {
  let token = _getToken?.() ?? null;
  let res = await fetch(`${API_URL}${path}`, { headers: buildHeaders(token) });
  if (res.status === 401) {
    token = await tryRefresh();
    if (!token) { _onUnauthorized?.(); throw new Error('Sessão expirada'); }
    res = await fetch(`${API_URL}${path}`, { headers: buildHeaders(token) });
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { message?: string };
    throw new Error(body.message ?? 'Erro na requisição');
  }
  return res.text();
}

/**
 * Sobe a fila de marcações feitas offline (P4).
 *
 * Chamado quando a rede volta. Usa `fetch` direto, e não `api()`, para não entrar
 * de novo no caminho que enfileira — um item que falhasse voltaria para a fila
 * duas vezes.
 */
export async function flushOutbox(): Promise<{ sent: number; failed: number }> {
  if (queueSize() === 0) return { sent: 0, failed: 0 };

  const token = _getToken?.() ?? null;
  return flush((p: Pending) => fetch(`${API_URL}${p.path}`, {
    method: p.method,
    headers: buildHeaders(token),
    body: p.body,
  }));
}

export { queueSize as pendingCount };
