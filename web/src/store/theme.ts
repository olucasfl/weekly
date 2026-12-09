/**
 * Troca de tema (V2). Guia §2.5.
 *
 * Três estados: `light`, `dark`, `auto` (segue o sistema). Padrão **`auto`**.
 *
 * Regras que o resto do app depende:
 *  - `data-theme` no `<html>` é SEMPRE `light` ou `dark`, nunca `auto`. É o que o CSS lê.
 *  - A preferência crua vive em `data-theme-pref`, para o seletor saber o que marcar.
 *  - Em `auto`, um listener do `matchMedia` reescreve `data-theme` quando o sistema
 *    muda, sem recarregar.
 *  - O valor inicial é aplicado por um script inline no `index.html`, ANTES de qualquer
 *    CSS: sem ele o primeiro paint sai no tema errado e pisca.
 */
import { create } from 'zustand';
import { withTransition } from '../lib/motion';

export type ThemePref = 'light' | 'dark' | 'auto';
export type Resolved = 'light' | 'dark';

export const THEME_KEY = 'weekly:theme';

/** Espelha `--bg` de cada tema (tokens.css). A barra de status do sistema segue o app. */
const BAR_COLOR: Record<Resolved, string> = {
  light: '#F4F3F8',
  dark: '#121119',
};

const systemQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function resolve(pref: ThemePref): Resolved {
  if (pref === 'auto') return systemQuery().matches ? 'dark' : 'light';
  return pref;
}

function readPref(): ThemePref {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'auto') return raw;
  } catch { /* modo privado */ }
  return 'auto';
}

/**
 * Aplica o tema resolvido ao documento.
 *
 * A `<meta name="theme-color">` sem media query é atualizada à mão porque o standalone
 * do iOS lê a primeira que casa no momento em que a view é criada — as duas tags com
 * `media` do `index.html` cobrem o navegador, esta cobre o app instalado.
 */
function apply(pref: ThemePref) {
  const resolved = resolve(pref);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themePref = pref;
  document.querySelector('meta[name="theme-color"]:not([media])')
    ?.setAttribute('content', BAR_COLOR[resolved]);
}

type ThemeStore = {
  pref: ThemePref;
  resolved: Resolved;
  /** Troca a preferência. A troca é animada com View Transition de 260ms (§7.4). */
  setPref: (pref: ThemePref) => void;
  /** Ciclo claro → escuro → auto, para o botão único do header. */
  cycle: () => void;
};

export const useThemeStore = create<ThemeStore>((set, get) => ({
  pref: 'auto',
  resolved: 'light',

  setPref: (pref) => {
    try {
      localStorage.setItem(THEME_KEY, pref);
    } catch { /* modo privado */ }
    withTransition(() => {
      apply(pref);
      set({ pref, resolved: resolve(pref) });
    });
  },

  cycle: () => {
    const order: ThemePref[] = ['light', 'dark', 'auto'];
    const next = order[(order.indexOf(get().pref) + 1) % order.length];
    get().setPref(next);
  },
}));

/**
 * Chamado uma vez no `main.tsx`. O script inline do `index.html` já pintou o tema
 * certo; aqui só sincronizamos o store com o DOM e ligamos o listener do sistema.
 */
export function initTheme() {
  const pref = readPref();
  apply(pref);
  useThemeStore.setState({ pref, resolved: resolve(pref) });

  // Em `auto`, seguir o sistema sem recarregar. O listener fica sempre ligado: trocar
  // para `auto` depois não exige religar nada.
  systemQuery().addEventListener('change', () => {
    const current = useThemeStore.getState().pref;
    if (current !== 'auto') return;
    withTransition(() => {
      apply('auto');
      useThemeStore.setState({ resolved: resolve('auto') });
    });
  });
}
