/**
 * Primitivos de interface (V5). Guia §6.
 *
 * Os componentes pequenos vivem todos aqui porque são casca fina sobre o CSS de
 * `styles/components.css` — a regra de cada estado está lá, não aqui. Os que têm
 * comportamento de verdade (folha, toast, menu, diálogo de escopo) têm arquivo
 * próprio.
 *
 * Duas regras valem para todos:
 *  - elemento de verdade: `<button>` para ação, `<a href>` para navegação,
 *    `<input>` + `<label>` para campo. Nunca `onClick` em `div` (§11.3).
 *  - zero hex: toda cor sai de token.
 */
import {
  forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes, useId,
} from 'react';

/* ─── 6.1 Botão ───────────────────────────────────────────────────────────── */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  block?: boolean;
  /** Troca o texto por spinner + `loadingText`, sem mudar a largura. */
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', block, loading, loadingText = 'Salvando…',
    icon, children, className, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={[
        'btn', `btn--${variant}`,
        size === 'sm' ? 'btn--sm' : '',
        block ? 'btn--block' : '',
        className ?? '',
      ].filter(Boolean).join(' ')}
      // O foco PERMANECE onde está durante o loading: `aria-busy` + `disabled` tiram
      // o botão da ordem de tabulação e o foco pularia para o body (§6.1).
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <><span className="spinner" aria-hidden />{loadingText}</> : <>{icon}{children}</>}
    </button>
  );
});

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Obrigatório: todo botão só-ícone precisa de nome acessível (§11.3). */
  label: string;
  danger?: boolean;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton({ label, danger, children, className, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        className={['btn-icon', danger ? 'btn-icon--danger' : '', className ?? '']
          .filter(Boolean).join(' ')}
        aria-label={label}
        title={label}
        {...rest}
      >
        {children}
      </button>
    );
  },
);

/** A tecla desenhada na interface — atalho que ninguém descobre não existe (§9.1). */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

/* ─── 6.2 Campo ───────────────────────────────────────────────────────────── */

type FieldProps = {
  label?: string;
  hint?: string;
  /** Mensagem de erro. Nunca só a borda vermelha: quem não vê a cor não vê a borda. */
  error?: string;
  children: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode;
};

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      {children({ id, invalid: !!error, describedBy: (error || hint) ? msgId : undefined })}
      {error
        ? <span className="field-error" id={msgId} role="alert">{error}</span>
        : hint ? <span className="field-hint" id={msgId}>{hint}</span> : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={`input${className ? ` ${className}` : ''}`} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={`textarea${className ? ` ${className}` : ''}`} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...rest }, ref) {
    return <select ref={ref} className={`select${className ? ` ${className}` : ''}`} {...rest} />;
  },
);

/* ─── 6.3 Chip e etiqueta ─────────────────────────────────────────────────── */

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  on?: boolean;
  /** Seleção única forte: ligado inverte por completo (pílulas de repetição). */
  strong?: boolean;
  large?: boolean;
  dot?: string;
};

export function Chip({ on, strong, large, dot, children, className, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      className={['chip', strong ? 'chip--strong' : '', large ? 'chip--lg' : '', className ?? '']
        .filter(Boolean).join(' ')}
      aria-pressed={on}
      {...rest}
    >
      {dot && <span className="chip-dot" style={{ background: dot }} aria-hidden />}
      {children}
    </button>
  );
}

export function Badge(
  { tone = 'neutral', children }:
  { tone?: 'neutral' | 'ok' | 'warn' | 'err' | 'info'; children: ReactNode },
) {
  return (
    <span className={`badge${tone === 'neutral' ? '' : ` badge--${tone}`}`}>{children}</span>
  );
}

/* ─── 6.5 Interruptor ─────────────────────────────────────────────────────── */

export function Switch({ on, onChange, label }: {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <span className="switch__knob" />
    </button>
  );
}

/** A linha inteira tem 46px e é clicável, mesmo que o trilho tenha 30. */
export function SwitchRow({ label, hint, on, onChange, children }: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (next: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <>
      <button type="button" className="switch-row" role="switch" aria-checked={on}
              onClick={() => onChange(!on)}>
        <span className="col">
          <span className="switch-row__label">{label}</span>
          {hint && <span className="switch-row__hint">{hint}</span>}
        </span>
        <span className="switch" aria-hidden data-on={String(on)}>
          <span className="switch__knob" />
        </span>
      </button>
      {on && children}
    </>
  );
}

/* ─── 6.10 Esqueleto ──────────────────────────────────────────────────────── */

export function Skeleton({ h = 15, w = '100%', r }: { h?: number; w?: number | string; r?: number }) {
  return (
    <span
      className="skeleton"
      aria-hidden
      style={{ display: 'block', height: h, width: w, borderRadius: r }}
    />
  );
}

/**
 * Esqueleto de um cartão de item, na **altura exata** do conteúdo real (§6.10):
 * título 17 + respiro 7 + meta 12, dentro do mesmo padding de 17/16.
 */
export function ItemSkeleton() {
  return (
    <div className="item" aria-hidden>
      <span className="item__check"><Skeleton h={24} w={24} r={8} /></span>
      <span className="item__body col" style={{ gap: 7 }}>
        <Skeleton h={17} w="62%" />
        <Skeleton h={12} w="38%" />
      </span>
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="stack" role="status" aria-label="Carregando">
      {Array.from({ length: rows }, (_, i) => <ItemSkeleton key={i} />)}
    </div>
  );
}

/* ─── 6.11 Estado vazio ───────────────────────────────────────────────────── */

/** O texto diz o que **está** (`Terça está livre`), nunca o que falta. */
export function Empty({ ring, title, text, action }: {
  ring?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {ring}
      <span className="empty__title">{title}</span>
      {text && <span className="empty__text">{text}</span>}
      {action}
    </div>
  );
}

/* ─── 6.13 Abas e segmentos ───────────────────────────────────────────────── */

export type SegItem<T extends string> = { value: T; label: string; count?: number };

/** `←` `→` movem, `Home`/`End` vão aos extremos (§6.13). */
export function Segmented<T extends string>({ items, value, onChange, ariaLabel }: {
  items: SegItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  function onKeyDown(e: React.KeyboardEvent) {
    const i = items.findIndex((it) => it.value === value);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next === -1) return;
    e.preventDefault();
    onChange(items[next].value);
  }

  return (
    <div className="seg" role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown}>
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          className="seg-tab"
          aria-selected={it.value === value}
          tabIndex={it.value === value ? 0 : -1}
          onClick={() => onChange(it.value)}
        >
          {it.label}
          {it.count !== undefined && <span className="seg-tab__count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ─── 6.15 Faixa de sequência ─────────────────────────────────────────────── */

/**
 * `aria-hidden` de propósito: o número ao lado já diz o mesmo em texto, e sete
 * quadradinhos lidos um a um não ajudam ninguém (§6.15).
 */
export function Streak({ days }: { days: ('done' | 'skip' | 'empty')[] }) {
  return (
    <span className="streak" aria-hidden>
      {days.map((d, i) => (
        <span
          key={i}
          className={`streak__cell${d === 'done' ? ' streak__cell--done' : d === 'skip' ? ' streak__cell--skip' : ''}`}
        />
      ))}
    </span>
  );
}

/* ─── barra de progresso ──────────────────────────────────────────────────── */

export function Meter({ value, max = 100, label }: { value: number; max?: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="meter" role="progressbar" aria-valuenow={value} aria-valuemin={0}
         aria-valuemax={max} aria-label={label}>
      <div className="meter__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * O que aparece quando uma consulta à API falha.
 *
 * Existe porque não existia: eram 26 consultas no app e nenhum estado de erro.
 * O padrão era `if (!data) return null`, que transforma uma API fora do ar numa
 * TELA EM BRANCO — sem título, sem explicação, sem jeito de tentar de novo. Para
 * quem usa, "em branco" e "não tenho nada cadastrado" são a mesma imagem, e as
 * duas são mentira quando o que houve foi um 404.
 *
 * A mensagem diz de quem é o problema ("não é você, e seus dados estão lá"),
 * porque o primeiro medo de quem vê a tela vazia é ter perdido o que cadastrou.
 */
export function LoadFailed({ what, error, onRetry }: {
  /** O que não carregou, em minúsculas: "suas integrações", "o histórico". */
  what: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  const detail = error instanceof Error ? error.message : null;
  return (
    <div className="empty" role="alert">
      <span className="empty__title">Não consegui carregar {what}</span>
      <span className="empty__text">
        Seus dados continuam salvos — foi a conexão com o servidor que falhou.
        {detail && <><br /><span className="muted">{detail}</span></>}
      </span>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>Tentar de novo</Button>
      )}
    </div>
  );
}
