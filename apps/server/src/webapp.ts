import { createReadStream, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { Readable } from 'node:stream';

import type { MiddlewareHandler } from 'hono';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
};

/** Only my server, product photos and exercise pictures. No third-party script can run. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://images.openfoodfacts.org https://images.openbeautyfacts.org https://raw.githubusercontent.com",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

function list(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? list(join(dir, e.name), root) : e.isFile() ? [relative(root, join(dir, e.name))] : [],
  );
}

/**
 * Serves the web build of the app. Paths are looked up in the list of files read at startup, so
 * a request can never reach anything else on disk; unknown pages get index.html (client routes).
 */
export function webApp(dir: string): MiddlewareHandler {
  const files = new Set(list(dir));
  if (!files.has('index.html')) throw new Error(`no web app in ${dir}`);
  return async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next();
    let path: string;
    try {
      path = decodeURIComponent(new URL(c.req.url).pathname).slice(1);
    } catch {
      return next();
    }
    if (!files.has(path)) {
      // A missing asset must stay a 404: answering HTML there would hide a broken build.
      if (extname(path)) return next();
      path = 'index.html';
    }
    const full = join(dir, path);
    c.header('content-type', TYPES[extname(path)] ?? 'application/octet-stream');
    c.header('content-length', String(statSync(full).size));
    c.header('content-security-policy', CSP);
    c.header('cache-control', path.startsWith('_expo/') || path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (c.req.method === 'HEAD') return c.body(null);
    return c.body(Readable.toWeb(createReadStream(full)) as ReadableStream);
  };
}
