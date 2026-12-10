/**
 * O ano de uma rotina (F7).
 *
 * O streak global responde "fui constante?". Este responde "fui constante
 * *nisto*?" — a pergunta que faz alguém não largar a academia na terceira semana.
 *
 * O mapa é de **ocorrências**, não de dias do calendário: uma rotina de segunda e
 * quarta tem ~104 quadradinhos no ano, não 365. Mostrar 365 com 261 vazios diria
 * que a pessoa falhou 261 vezes, o que é o oposto da verdade.
 */
import { Flame, Trophy } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { LoadFailed, Skeleton } from '../../components/ui';
import { useItemStats } from '../../lib/hooks';
import { formatDayMonth } from '../../lib/date';

const LABEL: Record<string, string> = {
  done: 'feito',
  skip: 'pulei',
  miss: 'não fiz',
};

export function ItemStatsSheet({ taskId, title, onClose }: {
  taskId: string;
  title: string;
  onClose: () => void;
}) {
  const { data, isLoading, isError, error, refetch } = useItemStats(taskId);

  return (
    <Sheet open onClose={onClose} title={title}>
      {isLoading && <Skeleton h={120} />}

      {/* A folha abria e não mostrava NADA: sem este ramo, uma chamada que falha
          cai entre o `isLoading` e o `data`, e sobra o título sozinho. */}
      {isError && (
        <LoadFailed what="o ano desta rotina" error={error} onRetry={() => void refetch()} />
      )}

      {data && data.total === 0 && (
        <p className="muted">Esta rotina ainda não caiu em nenhum dia no último ano.</p>
      )}

      {data && data.total > 0 && (
        <>
          <div className="stat-row">
            <div className="stat">
              <Flame size={17} aria-hidden />
              <strong className="tnum">{data.streak}</strong>
              <span>seguidas</span>
            </div>
            <div className="stat">
              <Trophy size={17} aria-hidden />
              <strong className="tnum">{data.best}</strong>
              <span>recorde</span>
            </div>
            <div className="stat">
              <strong className="tnum">{Math.round((data.done / data.total) * 100)}%</strong>
              <span>{data.done} de {data.total}</span>
            </div>
          </div>

          <h3 className="section-title">No último ano</h3>
          <div className="heatmap" role="img" aria-label={heatmapSummary(data)}>
            {data.days.map((d) => (
              <span
                key={d.date}
                className={`heatmap__cell heatmap__cell--${d.state}`}
                /* O title é o que um mouse revela; o aria-label do grupo acima é o
                   que um leitor de tela lê, porque 104 células lidas uma a uma
                   seriam dois minutos de nada. */
                title={`${formatDayMonth(d.date)} — ${LABEL[d.state]}`}
              />
            ))}
          </div>

          <div className="heatmap__legend">
            <span><i className="heatmap__cell heatmap__cell--done" /> feito</span>
            <span><i className="heatmap__cell heatmap__cell--skip" /> pulei</span>
            <span><i className="heatmap__cell heatmap__cell--miss" /> não fiz</span>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Uma frase no lugar de 104 células, para quem usa leitor de tela. */
function heatmapSummary(d: { done: number; total: number; streak: number }): string {
  return `${d.done} de ${d.total} ocorrências feitas no último ano. Sequência atual: ${d.streak}.`;
}
