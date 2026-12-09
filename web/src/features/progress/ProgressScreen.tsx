/**
 * Progresso (§6.16).
 *
 * O anel grande é o mesmo componente da marca em `variant="progress"` — a figura que
 * identifica o app é a figura que mede a semana, e é por isso que ela existe.
 *
 * O histórico continua sendo oito requests de `/dashboard` (um por semana): cada um
 * tem `staleTime` de 5 minutos e eles são independentes, então o gráfico aparece aos
 * poucos em vez de travar a tela. Não vale um endpoint novo no backend por isso.
 */
import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Flame, Target, TrendingUp } from 'lucide-react';
import { AppNav } from '../../components/AppNav';
import { WeekRing } from '../../components/WeekRing';
import { Meter, Skeleton } from '../../components/ui';
import { GoalsCard } from '../goals/GoalsCard';
import { ItemStatsSheet } from './ItemStatsSheet';
import { useItems } from '../../lib/hooks';
import { api } from '../../lib/api';
import { qk } from '../../lib/queryKeys';
import { addDaysISO, formatDayMonth, formatWeekRange, isoWeekNumber, todayISO, weekStartOf } from '../../lib/date';
import type { Dashboard } from '../../lib/types';

const HISTORY_WEEKS = 8;

export function ProgressScreen() {
  const weekStart = weekStartOf(todayISO());
  const [statsFor, setStatsFor] = useState<{ id: string; title: string } | null>(null);

  // Só rotinas: um evento de data única não tem sequência para contar.
  const { data: items } = useItems('recurring');
  const routines = items ?? [];

  const { data: dashboard, isLoading } = useQuery<Dashboard>({
    queryKey: qk.dashboard.one(weekStart),
    queryFn: () => api(`/dashboard?start=${weekStart}`),
  });

  const pastWeeks = Array.from({ length: HISTORY_WEEKS }, (_, i) =>
    addDaysISO(weekStart, -7 * (HISTORY_WEEKS - 1 - i)));

  const history = useQueries({
    queries: pastWeeks.map((ws) => ({
      queryKey: qk.dashboard.one(ws),
      queryFn: () => api<Dashboard>(`/dashboard?start=${ws}`),
      staleTime: 5 * 60_000,
    })),
  });

  const percent = dashboard?.percent ?? 0;
  const maxTotal = Math.max(1, ...history.map((h) => h.data?.total ?? 0));

  return (
    <>
      <AppNav />

      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">
              Semana {isoWeekNumber(weekStart)} · {formatWeekRange(weekStart)}
            </div>
            <h1 className="screen-head__title">Progresso</h1>
          </div>
        </header>

        <section className="progress-hero">
          <WeekRing
            size={148}
            variant="progress"
            done={Math.round((percent / 100) * 7)}
            today={null}
            label={`${percent}% da semana concluído`}
          />
          <div className="progress-hero__text">
            <span className="progress-hero__pct tnum">{percent}%</span>
            <span className="meta dim">
              {isLoading ? '—' : `${dashboard?.completed ?? 0} de ${dashboard?.total ?? 0} itens`}
            </span>
          </div>
        </section>

        <div className="stat-row">
          <Stat
            icon={<Flame size={17} strokeWidth={2} aria-hidden />}
            label="Sequência"
            value={isLoading ? '—' : `${dashboard?.streak ?? 0}`}
            unit={dashboard?.streak === 1 ? 'dia' : 'dias'}
          />
          <Stat
            icon={<TrendingUp size={17} strokeWidth={2} aria-hidden />}
            label="Feitos"
            value={isLoading ? '—' : `${dashboard?.completed ?? 0}`}
          />
          <Stat
            icon={<Target size={17} strokeWidth={2} aria-hidden />}
            label="Metas"
            value={isLoading ? '—' : `${dashboard?.goals?.completed ?? 0}/${dashboard?.goals?.total ?? 0}`}
          />
        </div>

        {/* histórico — barras em texto acessível, sem biblioteca de gráfico */}
        <section className="card">
          <div className="section-head">
            <h2 className="section-head__title">Últimas 8 semanas</h2>
          </div>
          <ul className="bars">
            {pastWeeks.map((ws, i) => {
              const d = history[i]?.data;
              const loading = history[i]?.isLoading;
              const h = d && maxTotal > 0 ? Math.max(3, Math.round((d.completed / maxTotal) * 100)) : 3;
              return (
                <li key={ws} className={`bars__col${ws === weekStart ? ' is-current' : ''}`}>
                  <span className="bars__track" aria-hidden>
                    {loading
                      ? <Skeleton h={30} r={5} />
                      : <span className="bars__fill" style={{ height: `${h}%` }} />}
                  </span>
                  <span className="bars__label">{formatDayMonth(ws)}</span>
                  <span className="sr-only">
                    Semana de {formatDayMonth(ws)}: {d?.completed ?? 0} de {d?.total ?? 0} feitos.
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {(dashboard?.byCategory?.length ?? 0) > 0 && (
          <section className="card">
            <div className="section-head">
              <h2 className="section-head__title">Por categoria</h2>
            </div>
            <ul className="stack">
              {dashboard!.byCategory.map((c) => (
                <li key={c.name} className="cat-stat">
                  <span className="cat-stat__top">
                    <span className="dot" style={{ background: c.color }} aria-hidden />
                    <span className="cat-stat__name">{c.name}</span>
                    <span className="meta dim tnum">{c.completed}/{c.total}</span>
                  </span>
                  <Meter value={c.completed} max={c.total}
                         label={`${c.name}: ${c.completed} de ${c.total}`} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* F7: cada rotina, com a sequência dela. É a pergunta "fui constante
            NISTO?", que o streak global não responde. */}
        {routines.length > 0 && (
          <section className="card">
            <div className="section-head">
              <h2 className="section-head__title">Suas rotinas</h2>
            </div>
            <ul className="stack">
              {routines.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="routine-row"
                    onClick={() => setStatsFor({ id: r.id, title: r.title })}
                  >
                    <span className="routine-row__name">{r.title}</span>
                    <span className="routine-row__go" aria-hidden>ver o ano →</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <GoalsCard weekStart={weekStart} />
      </main>

      {statsFor && (
        <ItemStatsSheet
          taskId={statsFor.id}
          title={statsFor.title}
          onClose={() => setStatsFor(null)}
        />
      )}
    </>
  );
}

function Stat({ icon, label, value, unit }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit?: string;
}) {
  return (
    <div className="stat">
      <span className="stat__icon">{icon}</span>
      <span className="stat__value tnum">
        {value}
        {unit && <span className="stat__unit"> {unit}</span>}
      </span>
      <span className="stat__label">{label}</span>
    </div>
  );
}
