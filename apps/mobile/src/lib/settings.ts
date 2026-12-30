import * as SecureStore from 'expo-secure-store';

import type { Connection } from './api';

const URL_KEY = 'mizan.serverUrl';
const TOKEN_KEY = 'mizan.token';
/** Never synced to iCloud or moved to another device; readable only while the phone is unlocked. */
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/** Server URL and device token live in the OS keychain / keystore, never in plain storage. */
export async function loadConnection(): Promise<Connection | null> {
  const [serverUrl, token] = await Promise.all([
    SecureStore.getItemAsync(URL_KEY, OPTIONS),
    SecureStore.getItemAsync(TOKEN_KEY, OPTIONS),
  ]);
  return serverUrl && token ? { serverUrl, token } : null;
}

export async function saveConnection(conn: Required<Connection>): Promise<void> {
  await SecureStore.setItemAsync(URL_KEY, conn.serverUrl, OPTIONS);
  await SecureStore.setItemAsync(TOKEN_KEY, conn.token, OPTIONS);
}

export async function clearConnection(): Promise<void> {
  await SecureStore.deleteItemAsync(URL_KEY, OPTIONS);
  await SecureStore.deleteItemAsync(TOKEN_KEY, OPTIONS);
}

/** The app-lock flag lives in the keychain too, so it can't be switched off by editing app files. */
export async function lockEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync('mizan.lock', OPTIONS)) === '1';
}

export async function setLockEnabled(on: boolean): Promise<void> {
  await SecureStore.setItemAsync('mizan.lock', on ? '1' : '0', OPTIONS);
}

const APPEARANCE_KEY = 'mizan.appearance';

/** Read at once, before the first screen, so the app never flashes in the wrong colours. */
export function loadAppearance(): 'dark' | 'light' | 'phone' {
  try {
    const saved = SecureStore.getItem(APPEARANCE_KEY, OPTIONS);
    return saved === 'light' || saved === 'dark' ? saved : 'phone';
  } catch {
    return 'phone';
  }
}

export async function saveAppearance(value: 'dark' | 'light' | 'phone'): Promise<void> {
  await SecureStore.setItemAsync(APPEARANCE_KEY, value, OPTIONS);
}
