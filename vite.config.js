import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptRecords } from './api/_records.js';

const ROOT = dirname(fileURLToPath(import.meta.url));

// Developer studio exposes only the three finalized sounds.
function referenceAuditions() {
  const routes = new Map([
    ['/sound-studio.html', ['tools/audio/reference-studio.html', 'text/html; charset=utf-8']],
  ]);
  return {
    name: 'reference-auditions',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const route = routes.get((req.url || '').split('?')[0]);
        if (!route || !['GET', 'HEAD'].includes(req.method)) return next();
        try {
          const body = readFileSync(resolve(ROOT, route[0]));
          res.setHeader('Content-Type', route[1]);
          res.setHeader('Content-Length', body.length);
          res.setHeader('Cache-Control', 'no-store');
          res.end(req.method === 'HEAD' ? undefined : body);
        } catch { res.statusCode = 404; res.end('Audition file not generated yet.'); }
      });
    },
  };
}

/* The testers' telemetry in dev: POST /api/telemetry is answered here, the way
   the Vercel function (api/telemetry.js) answers it, but records land in
   tools/playtest/.inbox/<free|strict|mixed>/<device>/<id>.json instead of Vercel Blob. */
function telemetryInbox() {
  return {
    name: 'telemetry-inbox',
    configureServer(server) {
      server.middlewares.use('/api/telemetry', (req, res) => {
        const send = (status, body) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
        if (req.method !== 'POST') return send(405, { error: 'POST only' });
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => {
          const got = acceptRecords(raw, req.headers['x-tester-key']);
          if (got.error) return send(got.status, { error: got.error });
          for (const r of got.records) {
            const out = resolve(ROOT, 'tools/playtest/.inbox', r.path.slice('telemetry/'.length));
            mkdirSync(dirname(out), { recursive: true });
            writeFileSync(out, r.text);
          }
          send(200, { stored: got.records.length, inbox: true });
        });
      });
    },
  };
}

/* The banks are ~850 KB of plain JSON written as JS object literals, all parsed
   at launch. V8 reads the same data through JSON.parse noticeably faster than
   through the JS parser, so in the build each `export const X = {...};` line of
   a bank becomes `export const X = JSON.parse('...')`. The generated files in
   src/ stay as they are; a line that is not pure JSON is left alone. */
const BANK_FILES = /[\\/]src[\\/](bank|lateBank|playtestV4Bank|tenBank|labBank)\.js$/;
function banksAsJson() {
  return {
    name: 'banks-as-json',
    apply: 'build',
    transform(code, id) {
      if (!BANK_FILES.test(id)) return null;
      let changed = 0;
      const out = code.replace(/^export const (\w+) = (.+);[ \t]*$/gm, (line, name, rhs) => {
        try { JSON.parse(rhs); } catch { return line; }
        changed += 1;
        return `export const ${name} = /*#__PURE__*/ JSON.parse(${JSON.stringify(rhs)});`;
      });
      return changed ? { code: out, map: null } : null;
    },
  };
}

/* A phone keeps :hover on whatever was tapped last until something else is
   tapped, so a button with a hover lift stayed lifted after its tap (a power-up
   in the tray, a rule chip). Every :hover rule is moved, at build and in dev,
   into @media (hover: hover), next to where it was: a mouse sees the same
   styles in the same cascade order, a finger never sees them. */
function hoverOnlyWithHover() {
  const inHoverMedia = (node) => {
    for (let p = node.parent; p; p = p.parent) {
      if (p.type === 'atrule' && /\(\s*hover\s*:\s*hover\s*\)/.test(p.params)) return true;
    }
    return false;
  };
  return {
    postcssPlugin: 'hover-only-with-hover',
    Rule(rule, { AtRule }) {
      if (!rule.selector.includes(':hover') || inHoverMedia(rule)) return;
      if (rule.parent && rule.parent.type === 'atrule' && /keyframes/i.test(rule.parent.name)) return;
      const hover = rule.selectors.filter((s) => s.includes(':hover'));
      const rest = rule.selectors.filter((s) => !s.includes(':hover'));
      const media = new AtRule({ name: 'media', params: '(hover: hover)' });
      media.append(rule.clone({ selectors: hover }));
      if (rest.length) {
        rule.selectors = rest;
        rule.after(media);
      } else {
        rule.replaceWith(media);
      }
    },
  };
}
hoverOnlyWithHover.postcss = true;

// Relative base keeps the build portable — it works served from a domain root
// (Vercel) or any sub-path without rebuilding.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    referenceAuditions(),
    telemetryInbox(),
    banksAsJson(),
    VitePWA({
      // 'prompt' (not autoUpdate): a new deploy waits behind a "Refresh" toast
      // instead of reloading out from under the player mid-pond. Registration is
      // done by the useRegisterSW() hook (see UpdatePrompt.jsx), so no auto-inject.
      registerType: 'prompt',
      injectRegister: null,
      // static files (not part of the JS/CSS graph) that must still be cached
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'robots.txt'],
      manifest: {
        name: 'Domino Path — Mosskip Pond',
        short_name: 'Domino Path',
        description: 'A cozy logic puzzle — guide Mosskip across the pond, one lilypad hop at a time.',
        lang: 'en',
        theme_color: '#74D2FB',
        background_color: '#74D2FB',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        categories: ['games', 'puzzle', 'entertainment'],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // precache the whole app shell so every pond plays fully offline
        // pieces-*.png is the board's pad/lotus/bud atlas (src/assets/board-mosskip)
        globPatterns: ['**/*.{js,css,html,svg,ico,woff2,webp,mp3,ogg}', 'assets/pieces-*.png', 'assets/goal-concepts-*.png', 'assets/pad-veined-*.png', 'assets/pad-dew-*.png', 'assets/pad-golden-*.png', 'pwa-*.png', 'maskable-*.png', 'apple-touch-icon.png'],
        globIgnores: ['**/og.png'], // the 1 MB social image is for crawlers, not offline
        cleanupOutdatedCaches: true,
        // A new deploy takes over on its own instead of waiting behind the
        // Refresh toast: an old cached build kept serving its old rules (several
        // flowers a pond) to players who never tapped it. The page already open
        // keeps its code; the next launch gets the new build.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
      devOptions: { enabled: false },
    }),
  ],
  css: {
    postcss: { plugins: [hoverOnlyWithHover()] },
  },
  build: {
    target: 'es2020',
    cssTarget: 'chrome80',
  },
});
