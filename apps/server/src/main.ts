import { serve } from '@hono/node-server';

import { createApp } from './app';
import { loadConfig } from './config';
import { FoodDb } from './foods';
import { writeSnapshot } from './snapshots';
import { Vault } from './vault';

const config = loadConfig();
const foods = new FoodDb(config.foodsDb);
const vault = new Vault({ dataDir: config.dataDir, memoryKib: config.argon2MemoryKib });
const app = createApp({ vault, foods, allowedLogins: config.allowedLogins });

if (config.allowedLogins.length === 0) {
  console.warn('MIZAN_ALLOWED_LOGINS is empty: Tailscale identity check disabled (dev only)');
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
    process.exit(0);
  });
}
