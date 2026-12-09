/**
 * `WeekRing` — o anel de sete arcos (V4). Guia §3.1, §3.2, §6.7.
 *
 * O ponto da direção visual: **o logo e o medidor de progresso são o mesmo
 * componente.** Arco cheio = dia cumprido, arco coral = hoje, arco vazio = ainda vem.
 * Não existe um SVG de logo separado do anel de progresso.
 *
 * Um só arquivo serve os dois temas porque o SVG lê token (`var(--ring-*)`), e serve
 * header, hero do dia, estado vazio, splash e a volta de 360° quando o dia fecha.
 */
import { useId } from 'react';

/**
 * Construção do guia §3.1: viewBox 48, raio 17, traço 5,5, rotações de 360/7.
 *
 * O `stroke-dasharray` NÃO é o 11.8 que o guia escreveu. Com
 * `stroke-linecap: round` cada ponta ganha meio traço, então o arco desenhado mede
 * `dash + stroke` — com 11.8 + 5.5 = 17.3 contra um passo de 15.26, os sete arcos se
 * tocam e o anel vira um círculo sólido de cores diferentes. Renderizado em 512px isso
 * fica óbvio; em 28px passa. A fórmula abaixo tira o traço e deixa uma fresta de
 * `0,62 × traço`, que é o que o desenho das pranchas mostra.
 */
const VIEW = 48;
const CENTER = VIEW / 2;
const RADIUS = 17;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;   // ≈ 106.81
const GAP_RATIO = 0.62;

/** Comprimento do traço cheio de um arco, já descontando as pontas arredondadas. */
export function arcDash(arcs: number, stroke: number, circumference = CIRCUMFERENCE) {
  return Math.max(0.5, circumference / arcs - stroke * (1 + GAP_RATIO));
}

/**
 * Reduções do §3.2: 32px mostra os 7 arcos; 24px vira 4 arcos com traço 8; 16px vira
 * 2 arcos com traço 11. A silhueta é um círculo, então ela sobrevive — o detalhe é
 * que se perde. Mínimo absoluto 16px.
 */
function geometryFor(size: number) {
  if (size >= 32) return { arcs: 7, stroke: 5.5 };
  if (size >= 24) return { arcs: 4, stroke: 8 };
  return { arcs: 2, stroke: 11 };
}

export type WeekRingProps = {
  /** Lado em px. Tamanhos em uso: 16, 24, 26, 28, 40, 52, 66. */
  size?: number;
  /**
   * `brand` = o lockup (4 arcos cheios + o coral), para header, favicon e splash.
   * `progress` = estado real, com `done` e `today`.
   */
  variant?: 'brand' | 'progress';
  /** Quantos dias da semana já estão cumpridos (0–7). */
  done?: number;
  /** Índice do dia de hoje na semana (0–6), ou `null` para não destacar nenhum. */
  today?: number | null;
  /** Índices dos dias pulados — desenhados no tom intermediário. */
  skipped?: number[];
  /** Monocromático: todos os arcos em `currentColor`. Impressão, e-mail, exportação. */
  mono?: boolean;
  /** Gira 360° uma vez — o dia que fechou em 100% (§7.1). */
  spin?: boolean;
  /**
   * Rótulo para leitor de tela. Com ele o SVG é `role="img"`; sem ele é decorativo
   * e sai da árvore de acessibilidade (§11.3).
   */
  label?: string;
  className?: string;
};

export function WeekRing({
  size = 28,
  variant = 'progress',
  done = 0,
  today = null,
  skipped = [],
  mono = false,
  spin = false,
  label,
  className,
}: WeekRingProps) {
  const { arcs, stroke } = geometryFor(size);
  const id = useId();

  // No lockup da marca o estado é fixo: 4 cheios e o 5º coral — §3.1
  const filled = variant === 'brand' ? Math.min(4, arcs) : Math.min(done, arcs);
  const highlight = variant === 'brand' ? Math.min(4, arcs - 1) : today;

  const arcLen = arcDash(arcs, stroke);
  const step = 360 / arcs;

  function colorOf(i: number): string {
    if (mono) return 'currentColor';
    if (i === highlight) return 'var(--ring-today)';
    if (skipped.includes(i)) return 'var(--ring-skip)';
    return i < filled ? 'var(--ring-full)' : 'var(--ring-empty)';
  }

  return (
    <svg
      className={[className, spin ? 'ring--spin' : ''].filter(Boolean).join(' ') || undefined}
      width={size}
      height={size}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      xmlns="http://www.w3.org/2000/svg"
      {...(label
        ? { role: 'img', 'aria-label': label }
        : { 'aria-hidden': true, focusable: false })}
    >
      {Array.from({ length: arcs }, (_, i) => (
        <circle
          key={`${id}-${i}`}
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={colorOf(i)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arcLen.toFixed(2)} ${CIRCUMFERENCE.toFixed(2)}`}
          transform={`rotate(${-90 + i * step} ${CENTER} ${CENTER})`}
        />
      ))}
    </svg>
  );
}

/** Lockup horizontal: anel + a palavra "Weekly". Header do PC, login, rodapé. */
export function WeekRingLockup({
  size = 28,
  className,
}: { size?: number; className?: string }) {
  return (
    <span className={`lockup${className ? ` ${className}` : ''}`}>
      <WeekRing size={size} variant="brand" label="Weekly" />
      <span className="lockup__word" style={{ fontSize: Math.round(size * 0.72) }}>
        Weekly
      </span>
    </span>
  );
}
