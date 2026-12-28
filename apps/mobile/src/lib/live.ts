import * as SecureStore from 'expo-secure-store';

import { parseLive, type LiveState } from './liveState';

/** What the running workout must not forget when the app closes: its rest and drop set. */
const KEY = 'mizan.live';

export const loadLive = (workoutId: string): LiveState => parseLive(SecureStore.getItem(KEY), workoutId);
export const saveLive = (state: LiveState): void => SecureStore.setItem(KEY, JSON.stringify(state));
