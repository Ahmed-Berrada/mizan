import { serve } from '@hono/node-server';

import { createApp } from './app';
import { loadConfig } from './config';
import { lockDataDir } from './datalock';
import { FoodDb } from './foods';
import { writeSnapshot } from './snapshots';
import { Vault } from './vault';

const config = loadConfig();
const foods = new FoodDb(config.foodsDb);
const vault = new Vault({ dataDir: config.dataDir, memoryKib: config.argon2MemoryKib });
const app = createApp({ vault, foods, allowedLogins: config.allowedLogins, releasesDir: config.releasesDir, webDir: config.webDir });

// Fail closed: without an allowlist anyone who reaches the port could create or unlock the vault.
if (config.allowedLogins.length === 0) {
  if (process.env.MIZAN_DEV_NO_IDENTITY !== '1') {
    console.error('MIZAN_ALLOWED_LOGINS is empty. Refusing to start (set MIZAN_DEV_NO_IDENTITY=1 for local development only).');
    process.exit(1);
  }
  console.warn('Tailscale identity check disabled (MIZAN_DEV_NO_IDENTITY=1): local development only');
}

// Kept in a variable for the whole run: a collected handle would drop the lock.
const dataLock = lockDataDir(config.dataDir);
if (!dataLock) {
  console.error('Another Mizan server or a restore is using this data folder. Refusing to start.');
  process.exit(1);
}

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  const { productCount } = foods.meta();
  console.info(`mizan server on :${info.port} · ${productCount} products · vault ${vault.initialized ? 'locked' : 'not initialized'}`);
});

const SNAPSHOT_EVERY_MS = 6 * 60 * 60 * 1000;
const snapshot = () => {
  try {
    const path = writeSnapshot(vault, config.dataDir);
    if (path) console.info(`snapshot written: ${path}`);
  } catch (err) {
    console.error('snapshot failed', err);
  }
};
setInterval(snapshot, SNAPSHOT_EVERY_MS).unref();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    snapshot();
    vault.lock();
    foods.close();
    dataLock.release();
    process.exit(0);
  });
}
