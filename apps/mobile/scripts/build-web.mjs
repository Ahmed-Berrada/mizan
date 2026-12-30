// Builds the web app into dist-web/ and writes a service worker that stores every file of that
// build, so the app opens without a network. API calls are never cached here.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const out = 'dist-web';
execFileSync('pnpm', ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', out, '--clear'], {
  stdio: 'inherit',
  env: { ...process.env, EXPO_NO_TELEMETRY: '1' },
});

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const files = walk(out).filter((f) => !/(sw\.js|metadata\.json|\.map)$/.test(f)).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(f));
const version = hash.digest('hex').slice(0, 12);
// Spelled as the browser requests them: it leaves [ ] and @ as they are.
const urls = files.map((f) => new URL(relative(out, f), 'http://x/').pathname).map((u) => (u === '/index.html' ? '/' : u));

// The figures are many: they are stored one by one after the app has opened, and kept
// from one version to the next (their names change when they change).
const isFigure = (u) => u.includes('/figures/');

writeFileSync(
  join(out, 'sw.js'),
  `const CACHE = 'mizan-${version}';
const FILES = ${JSON.stringify(urls.filter((u) => !isFigure(u)))};
const FIGURES = ${JSON.stringify(urls.filter(isFigure))};
const FIGURE_CACHE = 'figures';
let filling = false;
async function fillFigures(scheme) {
  if (filling) return;
  filling = true;
  try {
    const cache = await caches.open(FIGURE_CACHE);
    const have = (await cache.keys()).map((r) => new URL(r.url).pathname);
    // Old ones first, to make room. Then Milon and his exercises, the body map and him standing, then the rest, my theme before the other.
    for (const u of have) if (!FIGURES.includes(u)) await cache.delete(u);
    const rank = (u) => (/milon3d|still|\\/map-/.test(u) ? 0 : 2) + (u.includes('-' + scheme) ? 0 : 1);
    let failed = 0;
    for (const u of FIGURES.filter((u) => !have.includes(u)).sort((a, b) => rank(a) - rank(b))) {
      // One file that fails must not hold back the others; five in a row means offline or full.
      failed = await cache.add(u).then(() => 0, () => failed + 1);
      if (failed === 5) break;
    }
  } finally {
    filling = false;
  }
}
self.addEventListener('message', (e) => {
  if (e.data?.figures) e.waitUntil(fillFigures(e.data.figures));
});
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // The version before this one stays: a page still open on it can load its remaining screens.
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('mizan-') && k !== CACHE).slice(0, -1).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\\/(api|download|healthz)(\\/|$)/.test(url.pathname)) return;
  if (e.request.mode === 'navigate') {
    // Fresh page when the server answers within 3 s, else the stored one.
    e.respondWith(
      fetch(e.request, { signal: AbortSignal.timeout(3000) })
        .then((r) => (r.ok ? r : Promise.reject(new Error(String(r.status)))))
        .catch(async () => (await stored('/')) ?? Response.error()),
    );
    return;
  }
  e.respondWith(stored(e.request).then((hit) => hit ?? fetch(e.request)));
});
/** This version first, then the one before. */
async function stored(request) {
  return (await (await caches.open(CACHE)).match(request)) ?? caches.match(request);
}
${readFileSync(new URL('push-worker.js', import.meta.url), 'utf8')}`,
);
console.log(`web app ${version}: ${files.length} files`);
