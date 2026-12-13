/**
 * Cronômetro de estudos.
 *
 * Refeito no desenho do resto do app. A versão anterior era da época do CSS
 * antigo: botões soltos em círculos de 56px acima do relógio, horários sem
 * cartão ("Início08:26" colado), aviso sem estilo, modais próprios.
 *
 * Agora: o relógio é um cartão; embaixo dele fica a barra de controles, com a
 * ação principal (pausar/retomar) em destaque e as outras três como ícones; os
 * horários são uma grade de cartões; criar, editar e cancelar abrem a mesma
 * folha de baixo que o resto do app usa.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft, Eye, EyeOff, History, Maximize2, Minimize2, Pause, Pencil, Play, Plus,
  Sparkles, Timer, X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { AppNav } from '../../components/AppNav';
import { Sheet } from '../../components/Sheet';
import { Button, Empty, IconButton } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { isPWA } from '../../lib/pwa';
import { localISO } from '../../lib/date';
import { useStudyTimerTick } from './useStudyTimerTick';
import { useWakeLock } from './useWakeLock';
import { CheckpointList } from './CheckpointList';
import { SetupModal } from './SetupModal';
import { fmtDuration } from './format';

type RawSession = {
  id: string;
  totalCycles: number;
  cycleMinutes: number;
  startAt: string;
  pausedAt: string | null;
  totalPausedMs: number;
} | null;

function fmtTime(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "08:26", ou "amanhã, 08:26", ou "15/12, 08:26" — a hora sozinha engana se não for hoje. */
function fmtWhen(iso: string) {
  const d = new Date(iso);
  const hoje = localISO();
  const dia = localISO(d);
  if (dia === hoje) return fmtTime(iso);
  const amanha = localISO(new Date(Date.now() + 86_400_000));
  if (dia === amanha) return `amanhã, ${fmtTime(iso)}`;
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}, ${fmtTime(iso)}`;
}

function fmtCountdown(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function StudyTimerScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [modal, setModal] = useState<'create' | 'edit' | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [heroVisible, setHeroVisible] = useState(true);

  const { data: session, isLoading } = useQuery<RawSession>({
    queryKey: ['study-timer-session'],
    queryFn: () => api('/study-timer/session'),
  });

  const tick = useStudyTimerTick(session ?? null);
  const state = tick?.state ?? null;
  const now = tick?.now.getTime() ?? Date.now();

  useWakeLock(state?.status === 'active' && !state.isPaused);

  // Um PWA instalado já roda sem barra do navegador, e a API de tela cheia é
  // redundante e pouco confiável no iOS. Nele o modo foco só esconde a barra de
  // baixo; numa aba comum, entra em tela cheia também.
  const runningAsPWA = isPWA();

  useEffect(() => {
    if (runningAsPWA) return;
    function onFsChange() {
      if (!document.fullscreenElement) setFocusMode(false);
    }
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [runningAsPWA]);

  // A casca sempre reserva espaço para a barra de baixo; no modo foco ele é devolvido.
  useEffect(() => {
    document.querySelector('.shell')?.classList.toggle('shell--focus', focusMode);
    return () => { document.querySelector('.shell')?.classList.remove('shell--focus'); };
  }, [focusMode]);

  async function toggleFocusMode() {
    const next = !focusMode;
    setFocusMode(next);
    if (runningAsPWA) return;
    try {
      if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Sem tela cheia neste aparelho: o modo foco continua escondendo a barra.
    }
  }

  const refresh = () => qc.invalidateQueries({ queryKey: ['study-timer-session'] });
  const erro = (fallback: string) => (e: unknown) => toast.error(e instanceof Error ? e.message : fallback);

  const cancelMutation = useMutation({
    mutationFn: () => api('/study-timer/session', { method: 'DELETE' }),
    onSuccess: () => { void refresh(); setCancelOpen(false); toast.show('Sessão cancelada.'); },
    onError: erro('Não deu para cancelar a sessão.'),
  });
  const pauseMutation = useMutation({
    mutationFn: () => api('/study-timer/session/pause', { method: 'POST', body: '{}' }),
    onSuccess: () => void refresh(),
    onError: erro('Não deu para pausar.'),
  });
  const resumeMutation = useMutation({
    mutationFn: () => api('/study-timer/session/resume', { method: 'POST', body: '{}' }),
    onSuccess: () => void refresh(),
    onError: erro('Não deu para retomar.'),
  });

  /*
   * Progresso pelo TEMPO decorrido, não pelos marcos passados.
   *
   * Contar marcos dava 1/7 (14%) no instante em que a sessão começava — o marco
   * zero, o "Início", já conta como passado — e a barra saltava em degraus de um
   * ciclo. Pelo relógio ela anda de verdade, e `now` já vem congelado na hora da
   * pausa, então a barra também para.
   */
  let progressPct = 0;
  if (state) {
    const inicio = new Date(state.startAt).getTime();
    const fim = new Date(state.endAt).getTime();
    progressPct = state.status === 'completed' ? 100
      : state.status === 'scheduled' ? 0
        : Math.min(100, Math.max(0, Math.round(((now - inicio) / (fim - inicio)) * 100)));
  }
  const passedCount = state?.checkpoints.filter((c) => c.passed).length ?? 0;
  const totalCycles = session?.totalCycles ?? 0;
  const running = state?.status === 'active';

  return (
    <>
      {!focusMode && <AppNav />}

      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">Perfil · Foco</div>
            <h1 className="screen-head__title">Cronômetro</h1>
          </div>
          <div className="screen-head__actions">
            <IconButton label="Histórico" onClick={() => navigate('/foco/historico')}>
              <History size={18} />
            </IconButton>
            <IconButton label={focusMode ? 'Sair do modo foco' : 'Modo foco'} onClick={toggleFocusMode}>
              {focusMode ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </IconButton>
            <IconButton label="Voltar ao perfil" onClick={() => navigate('/perfil')}>
              <ChevronLeft size={18} />
            </IconButton>
          </div>
        </header>

        <div className="timer">
          {isLoading && <div className="skeleton timer__skeleton" />}

          {!isLoading && !state && (
            <Empty
              ring={<Timer size={44} strokeWidth={1.2} className="timer__empty-icon" />}
              title="Nenhuma sessão agendada"
              text="Escolha quantos ciclos de 30 minutos e o horário de início."
              action={(
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setModal('create')}>
                  Nova sessão
                </Button>
              )}
            />
          )}

          {state && (
            <>
              <section
                className={`timer-hero${state.status === 'completed' ? ' is-completed' : ''}${state.isPaused ? ' is-paused' : ''}`}
                aria-live="off"
              >
                {heroVisible ? (
                  <>
                    {state.status === 'scheduled' && (
                      <>
                        <div className="timer-hero-label">Começa em</div>
                        <div className="timer-hero-value">{fmtCountdown(new Date(state.startAt).getTime() - now)}</div>
                        <div className="timer-hero-sub">Início {fmtWhen(state.startAt)}</div>
                      </>
                    )}
                    {running && state.isPaused && (
                      <>
                        <div className="timer-hero-label">Pausado</div>
                        <div className="timer-hero-value">{fmtCountdown(new Date(state.endAt).getTime() - now)}</div>
                        <div className="timer-hero-sub">Retome quando estiver pronto</div>
                      </>
                    )}
                    {running && !state.isPaused && (
                      <>
                        <div className="timer-hero-label">Tempo restante</div>
                        <div className="timer-hero-value">{fmtCountdown(new Date(state.endAt).getTime() - now)}</div>
                        <div className="timer-hero-sub">
                          Ciclo {Math.min(passedCount, totalCycles)} de {totalCycles} · termina {fmtWhen(state.endAt)}
                        </div>
                      </>
                    )}
                    {state.status === 'completed' && (
                      <>
                        <div className="timer-hero-label timer-hero-label--ok">
                          <Sparkles size={13} aria-hidden /> Sessão concluída
                        </div>
                        <div className="timer-hero-value">
                          {fmtDuration(totalCycles * (session?.cycleMinutes ?? 30))}
                        </div>
                        <div className="timer-hero-sub">de estudo focado — bom trabalho!</div>
                      </>
                    )}

                    <div className="timer-hero-progress" role="progressbar" aria-valuemin={0}
                         aria-valuemax={100} aria-valuenow={progressPct} aria-label="Progresso da sessão">
                      <div className="timer-hero-progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                  </>
                ) : (
                  <div className="timer-hero-hidden-msg">
                    <EyeOff size={26} strokeWidth={1.5} aria-hidden />
                    <div className="timer-hero-sub">Cronômetro oculto</div>
                  </div>
                )}
              </section>

              {state.status !== 'completed' && (
                <div className="timer-controls">
                  {running && (state.isPaused ? (
                    <Button variant="primary" className="timer-controls__main" icon={<Play size={17} />}
                            loading={resumeMutation.isPending} loadingText="Retomando…"
                            onClick={() => resumeMutation.mutate()}>
                      Retomar
                    </Button>
                  ) : (
                    <Button variant="secondary" className="timer-controls__main" icon={<Pause size={17} />}
                            loading={pauseMutation.isPending} loadingText="Pausando…"
                            onClick={() => pauseMutation.mutate()}>
                      Pausar
                    </Button>
                  ))}
                  <IconButton label={heroVisible ? 'Esconder cronômetro' : 'Mostrar cronômetro'}
                              onClick={() => setHeroVisible((v) => !v)}>
                    {heroVisible ? <Eye size={18} /> : <EyeOff size={18} />}
                  </IconButton>
                  <IconButton label="Editar sessão" onClick={() => setModal('edit')}>
                    <Pencil size={18} />
                  </IconButton>
                  <IconButton label="Cancelar sessão" danger onClick={() => setCancelOpen(true)}>
                    <X size={18} />
                  </IconButton>
                </div>
              )}

              <CheckpointList checkpoints={state.checkpoints} />

              {state.status === 'completed' && (
                <Button variant="primary" block icon={<Plus size={16} />} onClick={() => setModal('create')}>
                  Nova sessão
                </Button>
              )}
            </>
          )}
        </div>
      </main>

      {modal && (
        <SetupModal
          onClose={() => setModal(null)}
          session={modal === 'edit' ? session ?? null : null}
        />
      )}

      {cancelOpen && (
        <Sheet
          open
          onClose={() => setCancelOpen(false)}
          title="Cancelar a sessão?"
          footer={(
            <div className="stack" style={{ gap: 'var(--sp-3)' }}>
              <Button variant="danger" block loading={cancelMutation.isPending} loadingText="Cancelando…"
                      onClick={() => cancelMutation.mutate()}>
                Cancelar a sessão
              </Button>
              <Button variant="ghost" block disabled={cancelMutation.isPending}
                      onClick={() => setCancelOpen(false)}>
                Voltar
              </Button>
            </div>
          )}
        >
          <p>A sessão e o progresso dos ciclos somem. Não dá para desfazer.</p>
        </Sheet>
      )}
    </>
  );
}
