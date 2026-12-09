/**
 * Toast (§6.9).
 *
 * Um por vez — o novo substitui o anterior. Sai em 4s; **toda ação destrutiva nasce
 * com "Desfazer"** e aí o toast fica 8s. `role="status"` para o leitor de tela,
 * `role="alert"` só em erro.
 *
 * É o par da regra 5 do §7.3: a marcação é otimista e responde em menos de 100ms;
 * quando o servidor recusa, o estado reverte e **este** componente é quem conta.
 */
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, Check, Info } from 'lucide-react';

type Tone = 'ok' | 'err' | 'info';

type Toast = {
  id: number;
  text: string;
  tone: Tone;
  action?: { label: string; run: () => void };
};

type ShowOptions = {
  tone?: Tone;
  /** Dá ao toast um botão de ação. Com "Desfazer", ele fica 8s em vez de 4s. */
  action?: { label: string; run: () => void };
};

type ToastApi = {
  show: (text: string, options?: ShowOptions) => void;
  /** Atalho do caso mais comum: ação destrutiva com desfazer. */
  undo: (text: string, run: () => void) => void;
  error: (text: string) => void;
};

const Ctx = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(Ctx);
  if (!api) throw new Error('useToast precisa do <ToastHost> acima na árvore');
  return api;
}

const ICON: Record<Tone, ReactNode> = {
  ok: <Check size={20} />,
  err: <AlertTriangle size={20} />,
  info: <Info size={20} />,
};

export function ToastHost({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | null>(null);
  const seq = useRef(0);

  const clear = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const show = useCallback((text: string, options: ShowOptions = {}) => {
    clear();
    const id = ++seq.current;
    setToast({ id, text, tone: options.tone ?? 'ok', action: options.action });
    timer.current = window.setTimeout(
      () => setToast((t) => (t?.id === id ? null : t)),
      options.action ? 8000 : 4000,
    );
  }, [clear]);

  const api = useMemo<ToastApi>(() => ({
    show,
    undo: (text, run) => show(text, {
      action: {
        label: 'Desfazer',
        run: () => { run(); setToast(null); },
      },
    }),
    error: (text) => show(text, { tone: 'err' }),
  }), [show]);

  useEffect(() => clear, [clear]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toast-slot">
        {toast && (
          <div
            key={toast.id}
            className={`toast${toast.tone === 'err' ? ' toast--err' : ''}`}
            role={toast.tone === 'err' ? 'alert' : 'status'}
          >
            <span className="toast__icon" aria-hidden>{ICON[toast.tone]}</span>
            <span className="toast__text">{toast.text}</span>
            {toast.action && (
              <button type="button" className="toast__action" onClick={toast.action.run}>
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
