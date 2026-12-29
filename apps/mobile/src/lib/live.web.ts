import { parseAsk, parseLive, parsePrefs, type Ask, type LiveState, type SessionPrefs } from './liveState';

const KEY = 'mizan.live';

export const loadLive = (workoutId: string): LiveState => parseLive(localStorage.getItem(KEY), workoutId);
export const saveLive = (state: LiveState): void => localStorage.setItem(KEY, JSON.stringify(state));

const ASK = 'mizan.ask';

export const loadAsk = (): Ask | null => parseAsk(localStorage.getItem(ASK));
export const saveAsk = (ask: Ask | null): void => localStorage.setItem(ASK, JSON.stringify(ask));

const PREFS = 'mizan.session';

export const loadPrefs = (): SessionPrefs => parsePrefs(localStorage.getItem(PREFS));
export const savePrefs = (prefs: SessionPrefs): void => localStorage.setItem(PREFS, JSON.stringify(prefs));
