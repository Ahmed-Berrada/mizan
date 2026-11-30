import * as SecureStore from 'expo-secure-store';

import type { Connection } from './api';

const URL_KEY = 'mizan.serverUrl';
const TOKEN_KEY = 'mizan.token';

/** Server URL and device token live in the OS keychain / keystore, never in plain storage. */
export async function loadConnection(): Promise<Connection | null> {
  const [serverUrl, token] = await Promise.all([
    SecureStore.getItemAsync(URL_KEY),
    SecureStore.getItemAsync(TOKEN_KEY),
  ]);
  return serverUrl && token ? { serverUrl, token } : null;
}

export async function saveConnection(conn: Required<Connection>): Promise<void> {
  await SecureStore.setItemAsync(URL_KEY, conn.serverUrl);
  await SecureStore.setItemAsync(TOKEN_KEY, conn.token);
}

export async function clearConnection(): Promise<void> {
  await SecureStore.deleteItemAsync(URL_KEY);
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
