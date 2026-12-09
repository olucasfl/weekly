/**
 * Camada de motion (V6). Guia §7.
 *
 * Três camadas, nesta ordem de preferência:
 *   1. CSS puro — toda mudança de estado. É a maioria; zero JS, zero bundle.
 *   2. View Transitions — troca de tela e troca de tema (este arquivo).
 *   3. Motion (motion.dev) — só spring interrompível que segue o dedo, nos 3 pontos
 *      de gesto, importado via `motion/react-mini` dentro de `LazyMotion`.
 *
 * As cinco regras do §7.3, e a 1 é a que este arquivo garante: com
 * `prefers-reduced-motion`, o **estado final é idêntico** — nada de "sem animação,
 * sem feedback".
 */
import { flushSync } from 'react-dom';

/** `true` se a pessoa pediu menos movimento no sistema. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type StartViewTransition = (cb: () => void) => { finished: Promise<void> };

/**
 * Roda `fn` dentro de uma View Transition quando o navegador tem a API e a pessoa não
 * pediu menos movimento. Sem suporte, roda direto — e o resultado é o mesmo, só sem
 * a transição.
 *
 * O `flushSync` é necessário: o React agenda a atualização para depois, e sem ele a
 * transição captura o estado antigo nas duas pontas e não acontece nada.
 */
export function withTransition(fn: () => void) {
  const doc = document as Document & { startViewTransition?: StartViewTransition };
  if (!doc.startViewTransition || prefersReducedMotion()) {
    fn();
    return;
  }
  doc.startViewTransition(() => flushSync(fn));
}

/**
 * Vibração curta ao marcar feito (M12b). Guia §8.8.
 *
 * Só Android: o Safari do iOS não expõe haptics para web, então nada pode depender
 * disto. Nunca mais de 10ms, nunca em scroll — e **nunca** com
 * `prefers-reduced-motion`, que é também uma preferência sobre feedback físico para
 * quem tem sensibilidade vestibular.
 */
export function tap(ms = 10) {
  if (prefersReducedMotion()) return;
  try {
    navigator.vibrate?.(ms);
  } catch { /* sem suporte */ }
}

/** Notação de spring do guia: `spring 420/30` = rigidez 420, amortecimento 30. */
export const spring = {
  /** Marcar feito, chip, seleção. */
  check: { type: 'spring', stiffness: 420, damping: 30 } as const,
  /** A linha que o dedo arrasta. */
  swipe: { type: 'spring', stiffness: 480, damping: 34 } as const,
  /** A folha de baixo subindo. */
  sheet: { type: 'spring', stiffness: 460, damping: 32 } as const,
  /** O aviso (toast) entrando. */
  toast: { type: 'spring', stiffness: 500, damping: 30 } as const,
};

/** Limiar de 40% da largura para o swipe confirmar — §7.1. */
export const SWIPE_THRESHOLD = 0.4;

/**
 * M5: trazer o campo focado para cima do teclado virtual.
 *
 * `interactive-widget=resizes-content` (em index.html) faz o navegador encolher a
 * viewport quando o teclado sobe, mas não rola até o campo — num formulário longo
 * dentro de uma folha, a pessoa digita atrás do teclado. Um `scrollIntoView` depois
 * que o teclado terminou de animar resolve.
 */
export function keepFocusVisible(e: { target: EventTarget | null }): void {
  const el = e.target as HTMLElement | null;
  if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
  window.setTimeout(() => {
    el.scrollIntoView({
      block: 'center',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, 320);
}
