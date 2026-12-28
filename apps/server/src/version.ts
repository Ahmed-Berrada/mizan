import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import pkg from '../package.json';

/**
 * Package version + fingerprint of the shared rules that decide which events are accepted. It
 * changes on its own when packages/core does, so phones retry what an older server refused.
 */
function serverVersion(): string {
  const core = new URL('../../../packages/core/src/', import.meta.url);
  const hash = createHash('sha256');
  const files = readdirSync(core).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  for (const file of files.sort()) hash.update(file).update(readFileSync(new URL(file, core)));
  return `${pkg.version}+${hash.digest('hex').slice(0, 8)}`;
}

export const SERVER_VERSION = serverVersion();
