/** A short message shown at the top of whichever screen is visible. */
export interface Notice {
  id: number;
  message: string;
  kind: 'success' | 'error' | 'info';
}

const DURATION_MS = { success: 2500, info: 5000, error: 6000 };

let current: Notice | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(notice: Notice | null): void {
  current = notice;
  for (const l of listeners) l();
}

export function notify(message: string, kind: Notice['kind'] = 'success'): void {
  clearTimeout(timer);
  set({ id: nextId++, message, kind });
  timer = setTimeout(() => set(null), DURATION_MS[kind]);
}

export function clearNotice(): void {
  clearTimeout(timer);
  set(null);
}

export const getNotice = (): Notice | null => current;

export function subscribeNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
