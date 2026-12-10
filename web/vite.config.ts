import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(dirname, '../shared/src'),
    },
  },
  plugins: [
    react(),
    VitePWA({
      // O registro é nosso (`lib/updates.ts`). O `registerSW.js` que o plugin
      // injeta só chama `register()` — não trata atualização nenhuma — e com
      // os dois no ar havia dois registros para o mesmo worker.
      injectRegister: null,
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // As 28 splashes do iOS somam alguns MB e o iOS as serve do próprio <link>;
        // pré-cachear tudo isso só encheria o Cache Storage sem necessidade.
        globIgnores: ['**/splash/**', '**/icon-master.svg'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      includeAssets: ['favicon.svg', 'favicon.ico', 'icon-180.png', 'mono-512.svg'],
      manifest: {
        id: '/',
        name: 'Weekly — Planejador Semanal',
        short_name: 'Weekly',
        description: 'Rotinas, eventos, metas e progresso da sua semana.',
        lang: 'pt-BR',
        dir: 'ltr',
        categories: ['productivity', 'lifestyle'],
        // A splash do Android é montada pelo navegador a partir de background_color +
        // o ícone 512, é UMA só e não é tematizável. Fica a placa violeta: aparece por
        // ~400ms e não vale distorcer a identidade por causa dela (guia §3.5).
        background_color: '#5B46E5',
        theme_color: '#F4F3F8',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          // A única adaptação de tema que o ícone aceita: Android 13+ usa isto quando
          // a pessoa liga "ícones temáticos" no sistema. Custa um SVG.
          { src: '/mono-512.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'monochrome' },
        ],
        shortcuts: [
          {
            name: 'Nova rotina',
            short_name: 'Nova',
            url: '/novo',
            icons: [{ src: '/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Hoje',
            short_name: 'Hoje',
            url: '/',
            icons: [{ src: '/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
  },
});
