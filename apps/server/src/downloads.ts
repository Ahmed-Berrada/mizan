import { language, locale, t } from '@mizan/core';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Only release APKs named by scripts/build-android.sh can be served: no paths, no other files. */
const APK = /^mizan-\d+\.\d+\.\d+\.apk$/;

export interface Release {
  file: string;
  bytes: number;
  sha256: string;
  builtAt: string;
}

const hashes = new Map<string, { mtime: number; sha256: string }>();

export function listReleases(dir: string): Release[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => APK.test(f))
    .map((file) => {
      const path = join(dir, file);
      const st = statSync(path);
      let cached = hashes.get(file);
      if (!cached || cached.mtime !== st.mtimeMs) {
        cached = { mtime: st.mtimeMs, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') };
        hashes.set(file, cached);
      }
      return { file, bytes: st.size, sha256: cached.sha256, builtAt: st.mtime.toISOString() };
    })
    .sort((a, b) => b.builtAt.localeCompare(a.builtAt));
}

export function releasePath(dir: string, file: string): string | null {
  if (!APK.test(file)) return null;
  const path = join(dir, file);
  return existsSync(path) ? path : null;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function downloadPage(releases: Release[]): string {
  const latest = releases[0];
  const body = latest
    ? `<p><a class="btn" href="/download/${escape(latest.file)}">${escape(t('Download {file}', { file: latest.file }))}</a></p>
       <p>${escape(t('{size} MB · built {date} UTC', { size: (latest.bytes / 1e6).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }), date: latest.builtAt.slice(0, 16).replace('T', ' ') }))}</p>
       <p class="mono">SHA-256 ${escape(latest.sha256)}</p>
       <ol><li>${escape(t('Open the file and allow installs from this browser when Android asks.'))}</li>
       <li>${escape(t("Open Milon and enter this server's address."))}</li></ol>`
    : `<p>${escape(t('No Android build yet.'))}</p>`;
  return `<!doctype html><html lang="${language()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(t('Milon download'))}</title><style>body{font:16px/1.5 system-ui;margin:0 auto;max-width:560px;padding:24px;background:#F6F5F1;color:#16181D}
.btn{display:inline-block;background:#1F6F5C;color:#fff;padding:14px 20px;border-radius:10px;text-decoration:none;font-weight:600}
.mono{font-family:ui-monospace,monospace;font-size:12px;word-break:break-all;color:#6B7078}
@media(prefers-color-scheme:dark){body{background:#0F1113;color:#F1F1EE}.btn{background:#4DB89A;color:#0F1113}}</style></head>
<body><h1>${escape(t('Milon for Android'))}</h1>${body}</body></html>`;
}
