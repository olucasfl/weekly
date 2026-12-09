/**
 * M3 — arrastar a linha para os lados.
 *
 * `←` pula (ou remove deste dia), `→` marca feito. É o gesto que todo app de lista no
 * celular tem e o Weekly não tinha: dava para marcar só acertando uma caixa de 22px.
 *
 * Regras que importam:
 *  - Só reage a toque e caneta. No mouse o gesto não existe — lá tem os botões.
 *  - Trava no eixo: enquanto a pessoa estiver rolando a lista na vertical, o arrasto
 *    horizontal não começa. Sem isso, rolar com o polegar torto dispara uma ação.
 *  - Sob "reduzir movimento" o cartão não desliza; a ação continua, só não anima.
 */
import { useRef, useState } from 'react';
import { prefersReducedMotion, tap } from './motion';

/** Fração da largura que precisa ser percorrida para a ação valer. */
export const SWIPE_COMMIT = 0.33;

/** Depois de quantos pixels na horizontal o gesto vira arrasto e não rolagem. */
const AXIS_LOCK = 12;

export type SwipeHandlers = {
  dx: number;
  swiping: boolean;
  bind: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
  };
};

export function useSwipe({ onLeft, onRight, disabled }: {
  onLeft?: () => void;
  onRight?: () => void;
  disabled?: boolean;
}): SwipeHandlers {
  const [dx, setDx] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const start = useRef<{ x: number; y: number; axis: 'none' | 'x' | 'y'; w: number } | null>(null);

  function reset() {
    start.current = null;
    setDx(0);
    setSwiping(false);
  }

  return {
    dx,
    swiping,
    bind: {
      onPointerDown(e) {
        if (disabled || e.pointerType === 'mouse') return;
        const w = (e.currentTarget as HTMLElement).getBoundingClientRect().width;
        start.current = { x: e.clientX, y: e.clientY, axis: 'none', w };
      },
      onPointerMove(e) {
        const s = start.current;
        if (!s) return;
        const dxNow = e.clientX - s.x;
        const dyNow = e.clientY - s.y;

        if (s.axis === 'none') {
          if (Math.abs(dyNow) > AXIS_LOCK && Math.abs(dyNow) > Math.abs(dxNow)) {
            s.axis = 'y';          // é rolagem: solta o gesto e não interfere
            return;
          }
          if (Math.abs(dxNow) > AXIS_LOCK) {
            s.axis = 'x';
            setSwiping(true);
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          } else {
            return;
          }
        }
        if (s.axis !== 'x') return;

        // Resistência nas pontas: não dá para arrastar para um lado sem ação.
        const limited = (dxNow < 0 && !onLeft) || (dxNow > 0 && !onRight) ? dxNow * 0.18 : dxNow;
        setDx(prefersReducedMotion() ? 0 : limited);
      },
      onPointerUp(e) {
        const s = start.current;
        if (!s || s.axis !== 'x') { reset(); return; }
        const travelled = e.clientX - s.x;
        const enough = Math.abs(travelled) > s.w * SWIPE_COMMIT;
        if (enough && travelled < 0 && onLeft) { tap(); onLeft(); }
        else if (enough && travelled > 0 && onRight) { tap(); onRight(); }
        reset();
      },
      onPointerCancel: reset,
    },
  };
}
