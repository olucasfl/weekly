import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { StudyCheckpoint } from '@shared/studyTimer';

function fmtTime(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Os marcos da sessão: o início, o fim de cada ciclo e o fim de tudo.
 *
 * Cada marco é um cartão com borda e um rótulo em cima. Antes eram textos soltos
 * — "Início08:26", "Fim11:26" — sem borda nem espaço entre o rótulo e a hora, e só
 * o primeiro e o último tinham rótulo, então a grade não tinha ritmo. O próximo
 * marco, o que está por vir, fica destacado.
 */
export function CheckpointList({ checkpoints }: { checkpoints: StudyCheckpoint[] }) {
  const prevPassedRef = useRef<Set<number>>(new Set());
  const [justPassed, setJustPassed] = useState<Set<number>>(new Set());

  useEffect(() => {
    const nowPassed = new Set(checkpoints.filter((c) => c.passed).map((c) => c.index));
    const newlyPassed = [...nowPassed].filter((i) => !prevPassedRef.current.has(i));
    prevPassedRef.current = nowPassed;
    if (newlyPassed.length > 0) {
      setJustPassed(new Set(newlyPassed));
      const t = setTimeout(() => setJustPassed(new Set()), 700);
      return () => clearTimeout(t);
    }
  }, [checkpoints]);

  const lastIndex = checkpoints.length - 1;
  const nextIndex = checkpoints.find((c) => !c.passed)?.index;

  return (
    <section aria-label="Horários da sessão">
      <h2 className="timer-section-title">Horários</h2>
      <div className="timer-grid">
        {checkpoints.map((cp) => {
          const classes = ['timer-tile', cp.passed ? 'passed' : 'upcoming'];
          if (cp.index === nextIndex) classes.push('is-next');
          if (justPassed.has(cp.index)) classes.push('just-passed');
          const rotulo = cp.index === 0 ? 'Início' : cp.index === lastIndex ? 'Fim' : `${cp.index}º ciclo`;

          return (
            <div
              key={cp.index}
              className={classes.join(' ')}
              style={{ animationDelay: `${Math.min(cp.index, 14) * 35}ms` }}
            >
              <span className="timer-tile-index">{rotulo}</span>
              <span className="timer-tile-time">{fmtTime(cp.at)}</span>
              {cp.passed && <Check size={14} className="timer-tile-check" strokeWidth={3} aria-label="já passou" />}
            </div>
          );
        })}
      </div>
    </section>
  );
}
