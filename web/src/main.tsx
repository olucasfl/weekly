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
 * P6: troca de versão sem recarregar por cima do que a pessoa está fazendo.
 *
 * Antes era `controllerchange` → `location.reload()` seco. Se a nova versão subisse
 * enquanto você digitava um formulário, o app recarregava e o texto ia embora, sem
 * aviso nenhum. Agora a página só recarrega quando não há nada aberto para perder;
 * havendo, espera o próximo momento em que não houver.
 */
if ('serviceWorker' in navigator) {
  let pending = false;

  /** Há algo que uma recarga destruiria? Folha aberta, modal, ou campo com texto. */
  function busy(): boolean {
    if (document.querySelector('.sheet, .modal')) return true;
    const el = document.activeElement as HTMLInputElement | null;
    return !!el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !!el.value;
  }

  function reloadWhenIdle() {
    if (!busy()) { window.location.reload(); return; }
    window.setTimeout(reloadWhenIdle, 2000);
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (pending) return;
    pending = true;
    reloadWhenIdle();
  });
}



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
