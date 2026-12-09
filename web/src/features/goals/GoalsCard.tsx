/**
 * O resumo de metas na Semana (§6.14).
 *
 * Só o essencial: título, contador e a barra. Mexer em meta — criar, editar, apagar —
 * é na tela de Metas (N6); aqui dá para contar +1, que é a única coisa que se faz com
 * uma meta no meio da semana.
 */
import { Link } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { Meter, Skeleton } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useGoalProgress, useGoals } from '../../lib/hooks';

export function GoalsCard({ weekStart }: { weekStart: string }) {
  const toast = useToast();
  const { data: goals = [], isLoading } = useGoals(weekStart);
  const bump = useGoalProgress(weekStart, (m) => toast.error(m));

  if (isLoading) {
    return (
      <section className="card">
        <Skeleton h={14} w="40%" />
        <Skeleton h={30} />
      </section>
    );
  }

  if (goals.length === 0) {
    return (
      <section className="card">
        <div className="section-head">
          <h2 className="section-head__title">Metas da semana</h2>
        </div>
        <p className="meta dim">Nenhuma meta nesta semana.</p>
        <Link className="btn btn--ghost btn--sm" to="/metas">Criar uma meta</Link>
      </section>
    );
  }

  const doneCount = goals.filter((g) => g.done).length;

  return (
    <section className="card">
      <div className="section-head">
        <h2 className="section-head__title">Metas da semana</h2>
        <Link className="meta link" to="/metas">
          {doneCount}/{goals.length} prontas
        </Link>
      </div>

      <ul className="goal-list">
        {goals.map((g) => (
          <li key={g.id} className={`goal${g.done ? ' is-done' : ''}`}>
            <div className="goal__top">
              <span className="goal__title">
                {g.category && (
                  <span className="dot" style={{ background: g.category.color }} aria-hidden />
                )}
                {g.title}
              </span>
              <span className="goal__count tnum">
                {g.count}/{g.target}
              </span>
              <button
                type="button"
                className="goal__bump"
                aria-label={g.done ? `${g.title} concluída` : `Contar mais um em ${g.title}`}
                disabled={g.done || bump.isPending}
                onClick={() => bump.mutate({ id: g.id, count: g.count + 1 })}
              >
                {g.done ? <Check size={15} strokeWidth={3} /> : <Plus size={15} strokeWidth={2.4} />}
              </button>
            </div>
            <Meter value={g.count} max={g.target} label={`${g.title}: ${g.count} de ${g.target}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}
