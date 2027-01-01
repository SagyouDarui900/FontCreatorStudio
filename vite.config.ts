import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command, mode }) => {
  const isHmrDisabled = process.env.DISABLE_HMR === 'true';
  const isVitest = Boolean(process.env.VITEST) || mode === 'test';

  return {
    base: './',
    esbuild:
      !isVitest && command === 'build'
        ? {
            drop: ['debugger'],
            pure: ['console.log', 'console.debug', 'console.info'],
          }
        : undefined,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'safe-pwa-dev-entry',
        apply: 'serve',
        enforce: 'pre',
        resolveId(id) {
          if (isHmrDisabled && id === '/@vite-plugin-pwa/pwa-entry-point-loaded') {
            return '\0safe-pwa-dev-entry';
          }
          return undefined;
        },
        load(id) {
          if (id === '\0safe-pwa-dev-entry') {
            // When DISABLE_HMR=true, Vite does not open an HMR WebSocket, so
            // vite-plugin-pwa's default import.meta.hot.send() rejects with
            // "send was called before connect". Return a safe no-op instead.
            return 'export default function registerDevSW() {}\n';
          }
          return undefined;
        },
      },
      VitePWA({
        registerType: 'prompt',
        // includeManifestIcons は false にする。既定値 true では manifest
        // の icons 3 件が precache に追加され、globPatterns でも同じ
        // ファイルを拾うため同一ファイルが 2 回列挙される。false にしても
        // globPatterns で拾われるため precache から消えない。
        includeManifestIcons: false,
        // includeAssets は指定しない。public/ のアイコン類は下の
        // globPatterns (**/*.{...,png,svg,...}) で precache されるため、
        // ここに列挙すると同一ファイルがマニフェストに 2 回入る。
        manifest: {
          id: './',
          name: 'Font Creator Studio',
          short_name: 'FontCreator',
          description: 'ブラウザ上で手書き・デザインフォントの作成、パス輪郭の単純化、クラスカーニング、見本帳PDF・HTML出力、OTF/TTF/WOFF2出力ができる和文フォント開発スタジオ。',
          theme_color: '#f7faf8',
          background_color: '#f7faf8',
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf,json,wasm}'],
          // Heavy lazy-loaded chunks (font compiler worker, WOFF2 WASM, ZIP,
          // large kanji/IVS/radical dictionaries, extended JIS sets) are cached
          // on first use via runtimeCaching below instead of inflating the
          // initial Service Worker precache on every first visit.
          globIgnores: [
            '**/assets/aistudio/**',
            '**/assets/vendor-paper-*.js',
            '**/assets/paper-core-*.js',
            '**/assets/fontWorker-*.js',
            '**/assets/compilerCore-*.js',
            '**/assets/dist-*.js',
            '**/assets/decompress-*.js',
            '**/assets/jszip*.js',
            '**/assets/kanjiDictionaryData-*.js',
            '**/assets/ivsExtendedData-*.js',
            '**/assets/kanjiIdsData-*.js',
            '**/assets/kanjiKangxiRadicalsData-*.js',
            '**/assets/kangxi214RadicalsData-*.js',
            '**/assets/jisLevel3-*.js',
            '**/assets/jisLevel4-*.js',
            '**/assets/hentaigana-*.js',
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MB limit for precaching core bundles
          // Google Fonts の CSS は precache に追加しない。2026-11-17 時点の
          // css2 応答は約 1.2 MB で、参照する woff2 は 744 件ある。合計は
          // maximumFileSizeToCacheInBytes を超え、URL は UA 依存で
          // ビルド時に列挙できない。オンライン時に取得したフォントは下の
          // CacheFirst の runtimeCaching で保持され、次回以降のオフラインで使える。
          // 初回オフラインで下絵フォントが使えない点は OfflineIndicator で表示する。
          // 上限は CSS が 120 件、実体 woff2（gstatic）が 900 件。和文フォントは
          // unicode-range ごとに多数へ分割されるため（計 700 件超）、十分な上限と
          // 容量逼迫時の自動パージ（purgeOnQuotaError）を設定して追い出しを抑える。
          runtimeCaching: [
            {
              urlPattern: /\/assets\/[^/]+\.(?:js|wasm)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-lazy-assets-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 90, // 90 days
                  purgeOnQuotaError: true,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                  purgeOnQuotaError: true,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 900,
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                  purgeOnQuotaError: true,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    worker: {
      format: 'es',
    },
    build: {
      rollupOptions: {
        output: {
          // vendor を別チャンクに分け、アプリ本体の更新で vendor キャッシュが
          // 無効化されないようにする。合計バイト数は変わらない。
          // opentype.js は遅延チャンク側にだけ残るため、ここでは分けない。
          manualChunks(id) {
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules/scheduler')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/paper')) {
              return 'vendor-paper';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('/src/data/jisLevel') ||
              id.includes('/src/data/jinmeiyoKanji.') ||
              id.includes('/src/data/hentaigana.') ||
              id.includes('/src/data/kanaPairs.') ||
              id.includes('/src/data/symbolSet') ||
              id.includes('/src/data/variants/')
            ) {
              return 'data-charsets';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    test: {
      globals: true,
      environment: 'node',
      setupFiles: ['./src/test/vitestSetup.ts'],
    },
  };
});