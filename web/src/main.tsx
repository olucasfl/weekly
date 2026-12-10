import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { configureApi } from './lib/api';
import { useAuthStore } from './store/auth';
import { initTheme } from './store/theme';
import './index.css';

initTheme();

/*
 * P6 + dez/2026: a troca de versão vive em `lib/updates.ts`.
 *
 * Aqui havia um `controllerchange` → recarregar quando não houvesse nada
 * aberto para perder. A intenção estava certa e o efeito era nulo: nada no
 * app mandava `SKIP_WAITING`, então nenhum worker novo ativava e esse evento
 * nunca disparava. O app não atualizava, e o código que cuidava disso parecia
 * estar cuidando.
 *
 * Agora quem decide é a pessoa, numa barra (`UpdateBanner`) — então não há
 * mais o que adivinhar sobre formulário aberto.
 */
import { watchForUpdates } from './lib/updates';

watchForUpdates();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      networkMode: 'offlineFirst',
      refetchOnReconnect: true,
    },
  },
});

configureApi(
  () => useAuthStore.getState().token,
  () => {
    // `clearSession` também limpa o cache de API do service worker (P5).
    useAuthStore.getState().clearSession();
    queryClient.clear();
  },
  () => useAuthStore.getState().refreshToken,
  (token) => useAuthStore.getState().setToken(token),
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
