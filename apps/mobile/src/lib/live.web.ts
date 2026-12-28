import { parseLive, type LiveState } from './liveState';

const KEY = 'mizan.live';

export const loadLive = (workoutId: string): LiveState => parseLive(localStorage.getItem(KEY), workoutId);
export const saveLive = (state: LiveState): void => localStorage.setItem(KEY, JSON.stringify(state));
