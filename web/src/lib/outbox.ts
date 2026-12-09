/**
 * Fila de marcações feitas offline (P4).
 *
 * O caso que isto resolve é concreto: academia no subsolo, sem sinal. Você
 * termina, abre o app, toca na caixinha — e até hoje recebia "você está offline,
 * conecte-se para fazer alterações". A marcação se perdia, e com ela a sequência.
 *
 * Agora ela entra numa fila em `localStorage` e sobe sozinha quando a rede volta.
 *
 * **Só marcações.** Criar, editar e apagar continuam recusando offline, de
 * propósito: marcar feito é idempotente (o mesmo PUT duas vezes dá no mesmo), e
 * criar não é — uma fila de criações rodando depois duplicaria itens que a pessoa
 * já recriou à mão, e ninguém quer descobrir isso uma semana depois.
 */

const KEY = 'weekly-outbox';
const MAX = 200;

export type Pending = {
  /** Chave de deduplicação: a última marcação do mesmo (item, dia) é a que vale. */
  key: string;
  path: string;
  method: string;
  body: string;
  at: number;
};

function read(): Pending[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Pending[]) : [];
  } catch {
    return [];
  }
}

function write(items: Pending[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(-MAX)));
  } catch {
    // Cota estourada ou modo privado: a fila é um conforto, não pode derrubar o app.
  }
}

export function queueSize(): number {
  return read().length;
}

/**
 * Enfileira uma marcação.
 *
 * Substitui a anterior do mesmo (item, dia): marcar, desmarcar e marcar de novo
 * offline tem que chegar ao servidor como **uma** marcação, não três — senão a
 * ordem de chegada decide o resultado, e a ordem não é garantida.
 */
export function enqueue(entry: Omit<Pending, 'at'>) {
  const items = read().filter((i) => i.key !== entry.key);
  items.push({ ...entry, at: Date.now() });
  write(items);
}

export function clearOutbox() {
  try { localStorage.removeItem(KEY); } catch { /* ignora */ }
}

/**
 * Sobe a fila inteira, em ordem.
 *
 * Erro de rede devolve o item para a fila; erro do servidor (4xx) descarta, porque
 * tentar de novo para sempre um PUT que o servidor recusa é um laço infinito com
 * uma mensagem que ninguém lê.
 */
export async function flush(
  send: (p: Pending) => Promise<Response>,
): Promise<{ sent: number; failed: number }> {
  const items = read();
  if (items.length === 0) return { sent: 0, failed: 0 };

  const left: Pending[] = [];
  let sent = 0;

  for (const item of items) {
    try {
      const res = await send(item);
      if (res.ok) { sent += 1; continue; }
      if (res.status >= 500) { left.push(item); continue; }
      // 4xx: o item não existe mais, ou o corpo não serve. Descarta sem alarde —
      // a pessoa apagou a rotina depois de marcá-la offline, e está tudo certo.
    } catch {
      left.push(item);
    }
  }

  write(left);
  return { sent, failed: left.length };
}
