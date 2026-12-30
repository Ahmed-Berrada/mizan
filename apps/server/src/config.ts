import { dirname, join } from 'node:path';
import { z } from 'zod';

const schema = z.object({
  MIZAN_PORT: z.coerce.number().int().min(1).max(65535).default(8795),
  /** Bind address. 127.0.0.1 by default; the container sets 0.0.0.0 (published on 127.0.0.1 by compose). */
  MIZAN_HOST: z.string().default('127.0.0.1'),
  MIZAN_DATA_DIR: z.string().min(1).default('./data'),
  MIZAN_FOODS_DB: z.string().min(1).default('./data/foods.sqlite'),
  /** Cosmetics database. Optional: without it, products are added by hand. */
  MIZAN_BEAUTY_DB: z.string().default(''),
  /** Weekly refresh of the official lists. Off unless asked (the container turns it on). */
  MIZAN_WATCH: z.enum(['on', 'off']).default('off'),
  /** Ask Open Food Facts for a barcode the food pack doesn't have. Off unless asked, as above. */
  MIZAN_LOOKUP: z.enum(['on', 'off']).default('off'),
  /** Send the notifications. Off unless asked, as above. */
  MIZAN_PUSH: z.enum(['on', 'off']).default('off'),
  /** Who runs this server (mailto: or https:), told to the push services, which ask for one. */
  MIZAN_PUSH_CONTACT: z.string().regex(/^(mailto:|https:\/\/)\S+$/).default('https://github.com/Ahmed-Berrada/mizan'),
  /** Address of the speech container. Empty = no dictation. */
  MIZAN_SPEECH_URL: z.string().default(''),
  /** Program that reads the text of a photo. */
  MIZAN_TESSERACT: z.string().min(1).default('tesseract'),
  /** Folder with release APKs to offer on /download (read-only mount). */
  MIZAN_RELEASES_DIR: z.string().min(1).default('./releases'),
  /** Folder with the web build of the app. Empty = API only. */
  MIZAN_WEB_DIR: z.string().default(''),
  /** Comma-separated Tailscale logins allowed in. Empty disables the check (local dev only). */
  MIZAN_ALLOWED_LOGINS: z.string().default(''),
  /** Argon2id memory cost in KiB. Lowered only in tests. */
  MIZAN_ARGON2_MEMORY_KIB: z.coerce.number().int().min(1024).default(65536),
});

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  foodsDb: string;
  beautyDb: string;
  watch: boolean;
  lookup: boolean;
  push: boolean;
  pushContact: string;
  speechUrl: string;
  tesseract: string;
  releasesDir: string;
  webDir: string | undefined;
  allowedLogins: string[];
  argon2MemoryKib: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.parse(env);
  return {
    port: parsed.MIZAN_PORT,
    host: parsed.MIZAN_HOST,
    dataDir: parsed.MIZAN_DATA_DIR,
    foodsDb: parsed.MIZAN_FOODS_DB,
    // Next to the food database unless told otherwise.
    beautyDb: parsed.MIZAN_BEAUTY_DB || join(dirname(parsed.MIZAN_FOODS_DB), 'beauty.sqlite'),
    watch: parsed.MIZAN_WATCH === 'on',
    lookup: parsed.MIZAN_LOOKUP === 'on',
    push: parsed.MIZAN_PUSH === 'on',
    pushContact: parsed.MIZAN_PUSH_CONTACT,
    speechUrl: parsed.MIZAN_SPEECH_URL.replace(/\/+$/, ''),
    tesseract: parsed.MIZAN_TESSERACT,
    releasesDir: parsed.MIZAN_RELEASES_DIR,
    webDir: parsed.MIZAN_WEB_DIR || undefined,
    allowedLogins: parsed.MIZAN_ALLOWED_LOGINS.split(',')
      .map((login) => login.trim().toLowerCase())
      .filter(Boolean),
    argon2MemoryKib: parsed.MIZAN_ARGON2_MEMORY_KIB,
  };
}
