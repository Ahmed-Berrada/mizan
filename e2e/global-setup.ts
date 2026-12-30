import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { makeFoodsDb } from './foods';

/** Exports the web app and makes the food file once; returns what removes them. */
export default function globalSetup() {
  const dir = mkdtempSync(join(tmpdir(), 'mizan-e2e-'));
  const remove = () => rmSync(dir, { recursive: true, force: true });
  const web = join(dir, 'web');
  try {
    // Not `build:web`: it empties the bundler cache each time and adds the offline copy, blocked here.
    execFileSync('pnpm', ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', web], {
      cwd: join(__dirname, '../apps/mobile'),
      env: { ...process.env, EXPO_NO_TELEMETRY: '1', CI: '1' },
      stdio: 'pipe',
    });
    process.env.E2E_WEB_DIR = web;
    process.env.E2E_FOODS_DB = makeFoodsDb(dir);
  } catch (error) {
    remove();
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };
    console.error(String(stdout ?? ''), String(stderr ?? ''));
    throw error;
  }
  return remove;
}
