import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type User = { id: string; name: string; email: string };

type AuthStore = {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  setSession: (user: User, token: string, refreshToken?: string) => void;
  setToken: (token: string) => void;
  setUser: (user: User) => void;
  clearSession: () => void;
};

/**
 * P5: sair leva junto o cache de respostas da API.
 *
 * O service worker guarda respostas autenticadas por até 24h em `api-cache`. Sem
 * isto, sair e outra pessoa abrir o app no mesmo aparelho via a semana, as metas e
 * as notas de quem saiu — servidas do cache, antes de qualquer 401.
 *
 * Mora aqui, e não na tela de perfil, porque sair acontece por três caminhos: o
 * botão, o 401 sem refresh possível e apagar a conta.
 */
async function clearApiCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete('api-cache');
  } catch {
    // Modo privado ou armazenamento bloqueado: nada a fazer, e nada a quebrar.
  }
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      refreshToken: null,
      setSession: (user, token, refreshToken) => set({ user, token, refreshToken: refreshToken ?? null }),
      setToken: (token) => set({ token }),
      setUser: (user) => set({ user }),
      clearSession: () => {
        set({ user: null, token: null, refreshToken: null });
        void clearApiCache();
      },
    }),
    { name: 'rotina-auth' },
  ),
);
