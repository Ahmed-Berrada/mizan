import { parseAsk, parseLive, type Ask, type LiveState } from './liveState';

const KEY = 'mizan.live';

export const loadLive = (workoutId: string): LiveState => parseLive(localStorage.getItem(KEY), workoutId);
export const saveLive = (state: LiveState): void => localStorage.setItem(KEY, JSON.stringify(state));

const ASK = 'mizan.ask';

export const loadAsk = (): Ask | null => parseAsk(localStorage.getItem(ASK));
export const saveAsk = (ask: Ask | null): void => localStorage.setItem(ASK, JSON.stringify(ask));
