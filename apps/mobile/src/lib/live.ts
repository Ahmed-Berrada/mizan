import * as SecureStore from 'expo-secure-store';

import { parseAsk, parseLive, parsePrefs, type Ask, type LiveState, type SessionPrefs } from './liveState';

/** What the running workout must not forget when the app closes: its rest and drop set. */
const KEY = 'mizan.live';

export const loadLive = (workoutId: string): LiveState => parseLive(SecureStore.getItem(KEY), workoutId);
export const saveLive = (state: LiveState): void => SecureStore.setItem(KEY, JSON.stringify(state));

const ASK = 'mizan.ask';

export const loadAsk = (): Ask | null => parseAsk(SecureStore.getItem(ASK));
export const saveAsk = (ask: Ask | null): void => SecureStore.setItem(ASK, JSON.stringify(ask));

const PREFS = 'mizan.session';

export const loadPrefs = (): SessionPrefs => parsePrefs(SecureStore.getItem(PREFS));
export const savePrefs = (prefs: SessionPrefs): void => SecureStore.setItem(PREFS, JSON.stringify(prefs));
