import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { plan } from './shared/agentCore.js';
import { handlePush } from './shared/pushInfra.js';

// Serves POST /api/agent during `vite dev` / `vite preview` with the same code
// Vercel runs in production, so no Vercel CLI is needed locally.
function agentApi(env) {
  const mount = (server) => {
    // Web Push API (same code as api/push/[action].js; memory store + timers when Upstash is not configured)
    server.middlewares.use('/api/push', (req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', async () => {
        const action = req.url.split('?')[0].replace(/^\/+/, '').split('/')[0];
        const out = await handlePush(action, { method: req.method, rawBody: raw, headers: req.headers }, env);
        res.statusCode = out.status;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(out.json));
      });
    });
    server.middlewares.use('/api/agent', (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        return res.end('POST only');
      }
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', async () => {
        res.setHeader('content-type', 'application/json');
        try {
          const out = await plan(JSON.parse(raw || '{}'), env);
          res.end(JSON.stringify(out));
        } catch (e) {
          console.error('[agent]', e.message);
          res.statusCode = 502;
          res.end(JSON.stringify({ error: 'The assistant is unavailable right now.', detail: e.message }));
        }
      });
    });
  };
  return { name: 'agent-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => {
  // Load ALL vars (no VITE_ prefix) for the server-side handler only.
  // Nothing here is exposed to the client bundle.
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };
  return {
    server: { host: true },
    preview: { host: true },
    plugins: [
      react(),
      tailwindcss(),
      agentApi(env),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'sw-extra.js'],
        manifest: {
          id: '/',
          name: 'Talk-to-Do',
          short_name: 'Talk-to-Do',
          description: 'Say it once. An AI agent plans the actions and runs them on your phone.',
          theme_color: '#f4efe8',
          background_color: '#05040a',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          categories: ['productivity', 'utilities'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          shortcuts: [
            { name: 'Speak a command', url: '/?listen=1', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
            { name: 'My day', url: '/?tab=today', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          importScripts: ['sw-extra.js'],
          cleanupOutdatedCaches: true,
        },
        devOptions: { enabled: false },
      }),
    ],
  };
});
