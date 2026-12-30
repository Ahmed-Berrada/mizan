import { createReadStream } from 'node:fs';

import { careSheet } from '@mizan/core';
import { serve } from '@hono/node-server';

import { createApp } from './app';
import { BeautyDb } from './beauty';
import { CareOptions } from './careoptions';
import { shippedGlossary, shippedLists } from './caredata';
import { loadConfig } from './config';
import { lockDataDir } from './datalock';
import { FoodDb } from './foods';
import { ProductLookup } from './lookup';
import { photoReader } from './ocr';
import { fetchText, postPush } from './outbound';
import { Push } from './push';
import { writeSnapshot } from './snapshots';
import { speechReader } from './speech';
import { Vault } from './vault';
import { CareWatch } from './watch';

const config = loadConfig();
const foods = new FoodDb(config.foodsDb);
const vault = new Vault({ dataDir: config.dataDir, memoryKib: config.argon2MemoryKib });
const beauty = new BeautyDb(config.beautyDb);
const watch = new CareWatch({ dataDir: config.dataDir, lists: shippedLists(), glossary: shippedGlossary(), fetchText, on: config.watch });
const options = new CareOptions(beauty, watch);
const push = new Push({ dataDir: config.dataDir, vault, post: postPush, contact: config.pushContact });
const app = createApp({
  vault,
  foods,
  beauty,
  watch,
  options,
  readPhoto: photoReader(config.tesseract, {
    score: (text) => careSheet(text, watch.index).ingredients.filter((i) => i.status !== 'unknown').length,
  }),
  lookup: new ProductLookup(config.lookup ? fetchText : null),
  readSpeech: speechReader(config.speechUrl),
  push,
  allowedLogins: config.allowedLogins,
  releasesDir: config.releasesDir,
  webDir: config.webDir,
});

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

// Reads the food file once so the system keeps it in memory: from the disk, a first search takes seconds.
const readAhead = async () => {
  try {
    for await (const chunk of createReadStream(config.foodsDb, { highWaterMark: 4 * 1024 * 1024 })) void chunk;
  } catch (err) {
    console.error('food file not read ahead', err);
  }
  await foods.ready;
  // Then what searches share, one at a time so that a request can pass between two.
  for (const usual of ['poulet', 'filet de poulet', 'escalope de dinde', 'vin', 'yaourt', 'fromage', 'pain', 'chocolat', 'sauce', 'jus']) {
    await new Promise((next) => setTimeout(next, 50));
    try {
      foods.search(usual, 20, 'fr');
    } catch (err) {
      return console.error('search not made ready', err);
    }
  }
};
void readAhead();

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

// Asks what is due: each source is read once a week, and tried again after a day when it failed.
const WATCH_EVERY_MS = 60 * 60 * 1000;
void watch.refresh();
setInterval(() => void watch.refresh(), WATCH_EVERY_MS).unref();

// Questions due now. Several times a minute, so one never comes late.
const ASK_EVERY_MS = 20_000;
if (config.push) setInterval(() => void push.tick(), ASK_EVERY_MS).unref();

// Scores of the cosmetics, ready before I ask. Quick when neither the file nor the lists changed.
const warm = () => {
  const started = performance.now();
  options.warm().then(
    (count) => {
      const seconds = (performance.now() - started) / 1000;
      if (seconds > 1) console.info(`cosmetics scored: ${count} in ${seconds.toFixed(1)} s`);
    },
    (err: unknown) => console.error('cosmetics: could not score', err),
  );
};
warm();
setInterval(warm, WATCH_EVERY_MS).unref();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    snapshot();
    vault.lock();
    foods.close();
    beauty.close();
    dataLock.release();
    process.exit(0);
  });
}
