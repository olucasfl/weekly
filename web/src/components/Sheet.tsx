/**
 * Folha de baixo (§6.8) — e, no PC, o mesmo componente vira painel centrado.
 *
 * Fecha por: botão X, toque no fundo, arraste para baixo além de 120px, `Esc`.
 * O foco vai para dentro ao abrir, fica preso, e volta ao elemento que abriu ao
 * fechar (§11.3). Isso não é enfeite: sem a armadilha de foco, o Tab sai da folha
 * para a página atrás, que o leitor de tela nem sabe que está coberta.
 */
import {
  useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './ui';
import { keepFocusVisible, prefersReducedMotion } from '../lib/motion';

const DRAG_CLOSE_PX = 120;

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled])',
  'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
].join(',');

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Rodapé fixo (os botões de ação). Rola o corpo, não ele. */
  footer?: ReactNode;
  children: ReactNode;
  /** Pedir confirmação antes de fechar — o aviso de alteração não salva (F5). */
  confirmClose?: () => boolean;
};

export function Sheet({ open, onClose, title, footer, children, confirmClose }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);

  const tryClose = useCallback(() => {
    if (confirmClose && !confirmClose()) return;
    onClose();
  }, [confirmClose, onClose]);

  // Guarda quem abriu, leva o foco para dentro, e devolve ao fechar.
  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel.current)?.focus();
    const body = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = body;
      openerRef.current?.focus?.();
    };
  }, [open]);

  // Esc fecha; Tab circula dentro da folha.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        tryClose();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, tryClose]);

  if (!open) return null;

  // Arraste para baixo. Segue o dedo e solta no limiar; `prefers-reduced-motion`
  // desliga o acompanhamento mas mantém o gesto funcionando (regra 1 do §7.3).
  function onPointerDown(e: RPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse') return;
    dragStart.current = e.clientY;
  }

  function onPointerMove(e: RPointerEvent<HTMLDivElement>) {
    if (dragStart.current === null) return;
    const dy = e.clientY - dragStart.current;
    if (dy > 0) setDragY(prefersReducedMotion() ? 0 : dy);
  }

  function onPointerUp() {
    const dy = dragY;
    dragStart.current = null;
    setDragY(0);
    if (dy > DRAG_CLOSE_PX) tryClose();
  }

  return createPortal(
    <>
      <div className="scrim" onClick={tryClose} aria-hidden />
      <div
        ref={panel}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
      >
        <div
          className="sheet__handle"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-hidden
        />
        <div className="sheet__head">
          <h2 className="sheet__title">{title}</h2>
          <IconButton label="Fechar" onClick={tryClose}><X size={20} /></IconButton>
        </div>
        {/* M5: o campo que recebe foco sobe acima do teclado virtual */}
        <div className="sheet__body scroller" onFocus={keepFocusVisible}>{children}</div>
        {footer && <div className="sheet__foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}
