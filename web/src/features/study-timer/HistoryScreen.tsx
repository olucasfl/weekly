import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, TrendingUp, Clock, Trophy, Check, X as XIcon } from 'lucide-react';
import { api } from '../../lib/api';
import { AppNav } from '../../components/AppNav';
import { Empty, IconButton } from '../../components/ui';
import { fmtDuration } from './format';

type HistorySession = {
  id: string;
  startAt: string;
  endAt: string;
  totalCycles: number;
  cycleMinutes: number;
  completed: boolean;
};

type History = {
  summary: { totalSessions: number; totalMinutes: number; weekMinutes: number };
  sessions: HistorySession[];
  page: number;
  pageSize: number;
  totalPages: number;
  totalItems: number;
};

function fmtTime(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "sáb., 12 de dez." — só a primeira letra em maiúscula (o CSS antigo capitalizava o "de"). */
function fmtDate(iso: string) {
  const s = new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', weekday: 'short' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function HistoryScreen() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);

  const { data, isLoading, isPlaceholderData } = useQuery<History>({
    queryKey: ['study-timer-history', page],
    queryFn: () => api(`/study-timer/history?page=${page}`),
    placeholderData: (prev) => prev,
  });

  const summary = data?.summary;

  return (
    <>
      <AppNav />
      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <span className="screen-head__eyebrow">Foco</span>
            <h1 className="screen-head__title">Histórico</h1>
          </div>
          <div className="screen-head__actions">
            <IconButton label="Voltar ao cronômetro" onClick={() => navigate('/foco')}>
              <ArrowLeft size={18} />
            </IconButton>
          </div>
        </header>

        <div className="timer">
          {isLoading && (
            <>
              <div className="skeleton timer__skeleton" />
              {[0, 1, 2].map((i) => <div key={i} className="skeleton timer__skeleton timer__skeleton--row" />)}
            </>
          )}

          {summary && (
            <div className="timer-stats-grid">
              <div className="timer-stat-tile">
                <Trophy size={18} aria-hidden />
                <div className="timer-stat-value">{summary.totalSessions}</div>
                <div className="timer-stat-label">simulados</div>
              </div>
              <div className="timer-stat-tile">
                <Clock size={18} aria-hidden />
                <div className="timer-stat-value">{fmtDuration(summary.totalMinutes)}</div>
                <div className="timer-stat-label">estudados</div>
              </div>
              <div className="timer-stat-tile timer-stat-tile--ok">
                <TrendingUp size={18} aria-hidden />
                <div className="timer-stat-value">{fmtDuration(summary.weekMinutes)}</div>
                <div className="timer-stat-label">na semana</div>
              </div>
            </div>
          )}

          {data && data.sessions.length === 0 && (
            <Empty
              ring={<Clock size={40} strokeWidth={1.4} className="timer__empty-icon" aria-hidden />}
              title="Nenhuma sessão ainda"
              text="Suas sessões concluídas ou canceladas vão aparecer aqui."
            />
          )}

          {data && data.sessions.length > 0 && (
            <ul className={`timer-history${isPlaceholderData ? ' is-loading' : ''}`}>
              {data.sessions.map((s) => (
                <li key={s.id} className="timer-history__row">
                  <span className={`timer-history__icon${s.completed ? ' is-ok' : ' is-err'}`}>
                    {s.completed ? <Check size={14} strokeWidth={3} aria-label="concluída" /> : <XIcon size={14} strokeWidth={3} aria-label="cancelada" />}
                  </span>
                  <span className="timer-history__main">
                    <span className="timer-history__date">{fmtDate(s.startAt)}</span>
                    <span className="timer-history__meta">
                      {fmtTime(s.startAt)}–{fmtTime(s.endAt)} · {s.totalCycles} ciclo{s.totalCycles !== 1 ? 's' : ''}
                    </span>
                  </span>
                  <span className={`timer-history__dur tnum${s.completed ? ' is-ok' : ''}`}>
                    {fmtDuration(s.totalCycles * s.cycleMinutes)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {data && data.totalPages > 1 && (
            <div className="timer-pager">
              <IconButton label="Página anterior" disabled={data.page <= 1 || isPlaceholderData}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}>
                <ChevronLeft size={18} />
              </IconButton>
              <span className="timer-pager__label tnum">{data.page} de {data.totalPages}</span>
              <IconButton label="Próxima página" disabled={data.page >= data.totalPages || isPlaceholderData}
                          onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}>
                <ChevronRight size={18} />
              </IconButton>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
