import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer().on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** Resolves once this very process says it listens: another one on the port can't pass for it. */
const listening = (child: ChildProcess, port: number) =>
  new Promise<void>((resolve, reject) => {
    let log = '';
    const read = (data: Buffer) => {
      log += data;
      if (log.includes(`mizan server on :${port}`)) resolve();
    };
    child.stdout?.on('data', read);
    child.stderr?.on('data', read);
    child.once('exit', (code) => reject(new Error(`server stopped (${code}): ${log}`)));
  });

export interface Server {
  url: string;
  /** Stops and starts it again on the same data: the vault is then locked. */
  restart: () => Promise<void>;
  close: () => Promise<void>;
}

/** The real server on a free port, with an empty data folder of its own. */
export async function startServer(): Promise<Server> {
  const dir = mkdtempSync(join(tmpdir(), 'mizan-e2e-data-'));
  let port = await freePort();
  let child: ChildProcess;
  const start = async () => {
    child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
      cwd: join(__dirname, '../apps/server'),
      // Nothing inherited: no setting of this machine can reach the test server.
      env: {
        PATH: process.env.PATH,
        MIZAN_PORT: String(port),
        MIZAN_DATA_DIR: dir,
        MIZAN_FOODS_DB: process.env.E2E_FOODS_DB,
        MIZAN_WEB_DIR: process.env.E2E_WEB_DIR,
        MIZAN_RELEASES_DIR: join(dir, 'releases'),
        MIZAN_ARGON2_MEMORY_KIB: '1024',
        MIZAN_DEV_NO_IDENTITY: '1',
      },
    });
    await listening(child, port);
  };
  const stop = () =>
    new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
    });
  // Another program can take the port between the moment it is found free and the moment the
  // server asks for it: then another port is tried.
  for (let attempt = 1; ; attempt++) {
    try {
      await start();
      break;
    } catch (error) {
      if (attempt === 3 || !String(error).includes('EADDRINUSE')) throw error;
      port = await freePort();
    }
  }
  return {
    url: `http://127.0.0.1:${port}`,
    restart: async () => {
      await stop();
      await start();
    },
    close: async () => {
      await stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
