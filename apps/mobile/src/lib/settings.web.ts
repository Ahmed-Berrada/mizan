import type { Connection } from './api';

/**
 * Web app version of settings.ts. A browser has no keychain: the token stays in this origin's
 * storage, which only my tailnet server can serve, and it can be revoked from the server.
 */
const URL_KEY = 'mizan.serverUrl';
const TOKEN_KEY = 'mizan.token';

export async function loadConnection(): Promise<Connection | null> {
  const serverUrl = localStorage.getItem(URL_KEY);
  const token = localStorage.getItem(TOKEN_KEY);
  return serverUrl && token ? { serverUrl, token } : null;
}

export async function saveConnection(conn: Required<Connection>): Promise<void> {
  localStorage.setItem(URL_KEY, conn.serverUrl);
  localStorage.setItem(TOKEN_KEY, conn.token);
  // Ask the browser not to evict the local database (unsent meals and sets live there).
  await navigator.storage?.persist?.().catch(() => false);
}

export async function clearConnection(): Promise<void> {
  localStorage.removeItem(URL_KEY);
  localStorage.removeItem(TOKEN_KEY);
}

/** Face ID needs the native app; the phone's own lock protects the web app. */
export async function lockEnabled(): Promise<boolean> {
  return false;
}

export async function setLockEnabled(): Promise<void> {}

const APPEARANCE_KEY = 'mizan.appearance';

export function loadAppearance(): 'dark' | 'light' | 'phone' {
  const saved = localStorage.getItem(APPEARANCE_KEY);
  return saved === 'light' || saved === 'phone' ? saved : 'dark';
}

export async function saveAppearance(value: 'dark' | 'light' | 'phone'): Promise<void> {
  localStorage.setItem(APPEARANCE_KEY, value);
}
