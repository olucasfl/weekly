import type { ReactNode } from 'react';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastHost } from './components/Toast';
import { NotFoundScreen } from './components/NotFoundScreen';
import { useAuthStore } from './store/auth';
import { api } from './lib/api';
import { qk } from './lib/queryKeys';
import { todayISO } from './lib/date';
import { AuthScreen } from './features/auth/AuthScreen';
import { VerifyEmailScreen } from './features/auth/VerifyEmailScreen';
import { VerifyEmailChangeScreen } from './features/auth/VerifyEmailChangeScreen';
import { ForgotPasswordScreen } from './features/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from './features/auth/ResetPasswordScreen';
import { WeekScreen } from './features/week/WeekScreen';

/*
 * P3: as telas que não são a primeira entram por `lazy`.
 *
 * A Semana é a tela de abertura e o destino das notificações, então ela fica no
 * bundle inicial — adiantar o carregamento dela é o ponto. O resto, inclusive o
 * cronômetro (que carrega CSS só dele), só baixa quando alguém vai lá.
 */
const AgendaScreen = lazy(() => import('./features/agenda/AgendaScreen').then((m) => ({ default: m.AgendaScreen })));
const GoalsScreen = lazy(() => import('./features/goals/GoalsScreen').then((m) => ({ default: m.GoalsScreen })));
const ProgressScreen = lazy(() => import('./features/progress/ProgressScreen').then((m) => ({ default: m.ProgressScreen })));
const ProfileScreen = lazy(() => import('./features/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const AgendasScreen = lazy(() => import('./features/agendas/AgendasScreen').then((m) => ({ default: m.AgendasScreen })));
const AgendaDetailScreen = lazy(() => import('./features/agendas/AgendaDetailScreen').then((m) => ({ default: m.AgendaDetailScreen })));
const InviteScreen = lazy(() => import('./features/agendas/InviteScreen').then((m) => ({ default: m.InviteScreen })));
const IntegrationsScreen = lazy(() => import('./features/integrations/IntegrationsScreen').then((m) => ({ default: m.IntegrationsScreen })));
const StudyTimerScreen = lazy(() => import('./features/study-timer/StudyTimerScreen').then((m) => ({ default: m.StudyTimerScreen })));
const HistoryScreen = lazy(() => import('./features/study-timer/HistoryScreen').then((m) => ({ default: m.HistoryScreen })));
import { OfflineBanner } from './components/OfflineBanner';
import { UpdateBanner } from './components/UpdateBanner';
import { ScreenFallback } from './components/ScreenFallback';
import { CityOnboarding } from './features/integrations/CityOnboarding';
import { PullToRefresh } from './components/PullToRefresh';
import { Splash } from './components/Splash';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();

  useEffect(() => {
    if (!user) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (Notification.permission !== 'granted') return;
    navigator.serviceWorker.ready.then((reg) =>
      reg.pushManager.getSubscription().then((sub) => {
        if (!sub) return;
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
        api('/push/timezone', { method: 'PATCH', body: JSON.stringify({ timezone }) }).catch(() => {});
      }),
    ).catch(() => {});
  }, [user?.id]);

  // N3: guarda para onde a pessoa ia. Sem isto, abrir o link de um dia sem sessão
  // levava ao login e de lá sempre à semana atual — a notificação do celular perdia
  // o dia que ela estava tentando abrir.
  if (!user) {
    return <Navigate to="/auth" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

function StudyTimerRoute({ children }: { children: ReactNode }) {
  const { data: profile, isLoading } = useQuery<{ studyTimerEnabled: boolean }>({
    queryKey: qk.profile.me(),
    queryFn: () => api('/auth/me'),
    staleTime: 30_000,
  });

  if (isLoading) return null;
  return profile?.studyTimerEnabled ? <>{children}</> : <Navigate to="/perfil" replace />;
}

/** Telas sem navegação: a casca fica estreita e centrada, sem espaço para a barra. */
const BARE_PATHS = new Set([
  '/auth', '/verificar-email', '/verificar-troca-email', '/esqueci-senha', '/redefinir-senha',
]);

const WIDE_SCREEN_PATHS = new Set(['/foco', '/foco/historico']);

/**
 * M12a: onde "puxar para atualizar" não entra.
 *
 * No login o gesto não tem o que atualizar e atrapalha quem rola o formulário; no
 * cronômetro ele recarrega a página no meio de uma sessão em andamento.
 */
const NO_PULL_PATHS = new Set([
  '/auth', '/verificar-email', '/verificar-troca-email', '/esqueci-senha',
  '/redefinir-senha', '/foco', '/foco/historico',
]);

/** Envolve em `PullToRefresh` só onde o gesto faz sentido (M12a). */
function MaybePull({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return enabled ? <PullToRefresh>{children}</PullToRefresh> : <>{children}</>;
}

export default function App() {
  const user = useAuthStore((s) => s.user);

  /*
   * A splash só existe no CARREGAMENTO da página, nunca ao navegar — e aqui
   * é o único lugar onde esse estado cabe, porque é o único que sobrevive a
   * trocar de aba. `useCallback` para a identidade não mudar: a splash guarda
   * a função em ref justamente porque este componente re-renderiza enquanto
   * ela está no ar.
   */
  const [splash, setSplash] = useState(true);
  const fecharSplash = useCallback(() => setSplash(false), []);

  const location = useLocation();
  const isWideScreen = WIDE_SCREEN_PATHS.has(location.pathname);
  const isBare = BARE_PATHS.has(location.pathname) || location.pathname.startsWith('/convite/');
  const canPull = !NO_PULL_PATHS.has(location.pathname) && !location.pathname.startsWith('/convite/');

  /*
   * `/`, `/dia/:date`, `/semana/:ws`, `/mes/:ym` e `/novo` são A MESMA tela.
   * Agrupar evita que trocar de dia conte como trocar de tela: remontaria a
   * WeekScreen, refazendo os pedidos e perdendo o lugar da rolagem a cada seta.
   */
  const raiz = location.pathname.split('/')[1] ?? '';
  const secao = ['', 'dia', 'semana', 'mes', 'novo'].includes(raiz) ? 'semana' : raiz;

  return (
    <ErrorBoundary>
      <ToastHost>
        {splash && <Splash aoSair={fecharSplash} />}
        <div className={[
          'shell',
          isBare ? 'shell--bare' : '',
          isWideScreen ? 'shell--wide' : '',
        ].filter(Boolean).join(' ')}>
          <UpdateBanner />
          <OfflineBanner />

          {/*
            Só para quem está dentro — em /auth não há conta a que associar a
            resposta. E espera a splash sair: uma folha subindo atrás de uma
            tela opaca gasta a própria animação sem ninguém ver.
          */}
          {user && !splash && <CityOnboarding />}
          <MaybePull enabled={canPull}>
            {/* O fallback era `null` — ver `ScreenFallback`. A `key` é a SEÇÃO, não
                o pathname: trocar de aba reanima, mas andar de dia dentro da
                Semana (`/dia/:date`) não remonta a tela nem refaz os pedidos. */}
            <Suspense fallback={<ScreenFallback />}>
            <div className="screen-anim" key={secao}>
            <Routes>
              {/* sem login */}
              <Route path="/auth" element={<AuthScreen />} />
              <Route path="/verificar-email" element={<VerifyEmailScreen />} />
              <Route path="/verificar-troca-email" element={<VerifyEmailChangeScreen />} />
              {/* o convite funciona com e sem conta: não passa pelo ProtectedRoute */}
              <Route path="/convite/:codigo" element={<InviteScreen />} />
              <Route path="/esqueci-senha" element={<ForgotPasswordScreen />} />
              <Route path="/redefinir-senha" element={<ResetPasswordScreen />} />

              {/* N1: dia, semana e mês na URL. `/` continua existindo porque é o
                  `start_url` do manifest e o destino das notificações antigas. */}
              <Route path="/" element={<ProtectedRoute><WeekScreen /></ProtectedRoute>} />
              <Route path="/dia/:date" element={<ProtectedRoute><WeekScreen view="list" /></ProtectedRoute>} />
              <Route path="/semana/:weekStart" element={<ProtectedRoute><WeekScreen view="list" /></ProtectedRoute>} />
              <Route path="/mes/:ym" element={<ProtectedRoute><WeekScreen view="month" /></ProtectedRoute>} />
              <Route path="/mes" element={<Navigate to={`/mes/${todayISO().slice(0, 7)}`} replace />} />

              <Route path="/agenda" element={<ProtectedRoute><AgendaScreen /></ProtectedRoute>} />
              {/* N5: as duas abas que mostravam a mesma tabela. Link antigo, favorito
                  e atalho do manifest continuam funcionando. */}
              <Route path="/rotinas" element={<Navigate to="/agenda" replace />} />
              <Route path="/eventos" element={<Navigate to="/agenda" replace />} />

              <Route path="/metas" element={<ProtectedRoute><GoalsScreen /></ProtectedRoute>} />
              <Route path="/progresso" element={<ProtectedRoute><ProgressScreen /></ProtectedRoute>} />
              <Route path="/perfil" element={<ProtectedRoute><ProfileScreen /></ProtectedRoute>} />
              <Route path="/agendas" element={<ProtectedRoute><AgendasScreen /></ProtectedRoute>} />
              <Route path="/agendas/:id" element={<ProtectedRoute><AgendaDetailScreen /></ProtectedRoute>} />
              <Route path="/integracoes" element={<ProtectedRoute><IntegrationsScreen /></ProtectedRoute>} />
              {/* atalho do manifest ("Nova rotina"): abre a Semana com o formulário
                  já aberto, em vez de largar a pessoa numa lista para procurar o botão */}
              <Route path="/novo" element={<ProtectedRoute><WeekScreen view="list" openForm /></ProtectedRoute>} />

              <Route path="/foco" element={<ProtectedRoute><StudyTimerRoute><StudyTimerScreen /></StudyTimerRoute></ProtectedRoute>} />
              <Route path="/foco/historico" element={<ProtectedRoute><StudyTimerRoute><HistoryScreen /></StudyTimerRoute></ProtectedRoute>} />

              {/* N2: antes, uma URL errada dava tela branca sem nada no console. */}
              <Route path="*" element={<NotFoundScreen />} />
            </Routes>
            </div>
            </Suspense>
          </MaybePull>
        </div>
      </ToastHost>
    </ErrorBoundary>
  );
}
