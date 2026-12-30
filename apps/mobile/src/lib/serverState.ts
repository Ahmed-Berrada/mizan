import type { Api } from './api';

export type ServerState = 'ready' | 'locked' | 'unreachable';

/** Asks the server how it is. Whatever keeps it from answering, a proxy error included, is "unreachable". */
export async function serverState(api: Pick<Api, 'status'>): Promise<ServerState> {
  try {
    return (await api.status()).unlocked ? 'ready' : 'locked';
  } catch {
    return 'unreachable';
  }
}
