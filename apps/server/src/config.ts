import { z } from 'zod';

const schema = z.object({
  MIZAN_PORT: z.coerce.number().int().min(1).max(65535).default(8795),
  /** Bind address. 127.0.0.1 by default; the container sets 0.0.0.0 (published on 127.0.0.1 by compose). */
  MIZAN_HOST: z.string().default('127.0.0.1'),
  MIZAN_DATA_DIR: z.string().min(1).default('./data'),
  MIZAN_FOODS_DB: z.string().min(1).default('./data/foods.sqlite'),
  /** Folder with release APKs to offer on /download (read-only mount). */
  MIZAN_RELEASES_DIR: z.string().min(1).default('./releases'),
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
  releasesDir: string;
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
    releasesDir: parsed.MIZAN_RELEASES_DIR,
    allowedLogins: parsed.MIZAN_ALLOWED_LOGINS.split(',')
      .map((login) => login.trim().toLowerCase())
      .filter(Boolean),
    argon2MemoryKib: parsed.MIZAN_ARGON2_MEMORY_KIB,
  };
}
