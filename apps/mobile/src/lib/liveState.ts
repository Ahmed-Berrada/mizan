import type { PlannedExercise } from '@mizan/core';

export interface LiveState {
  workoutId: string;
  /** When the rest ends, as a time: it keeps running while the phone is locked or the app closed. */
  rest: { endsAt: number; seconds: number } | null;
  /** A drop set asked for, or started (headId = its first step). */
  drop: { exerciseId: string; headId: string | null } | null;
  /** Exercises whose programmed drop set I turned into a normal set today. */
  noDrop: string[];
  /** When I opened the session: its clock runs from here. */
  startedAt: number;
}

/** What I chose for my sessions, kept on this phone. */
export interface SessionPrefs {
  /** The screen never sleeps during a session. */
  awake: boolean;
  /** Effort (RPE) is asked for each set. */
  rpe: boolean;
  /** The watch records my sessions, and its Shortcut is set up. */
  watch: boolean;
}

export function parsePrefs(text: string | null): SessionPrefs {
  const usual: SessionPrefs = { awake: true, rpe: true, watch: false };
  try {
    return { ...usual, ...(JSON.parse(text ?? 'null') as Partial<SessionPrefs> | null) };
  } catch {
    return usual;
  }
}

/** The stored state, if it belongs to this workout. */
export function parseLive(text: string | null, workoutId: string): LiveState {
  const empty: LiveState = { workoutId, rest: null, drop: null, noDrop: [], startedAt: Date.now() };
  try {
    const saved = JSON.parse(text ?? 'null') as LiveState | null;
    return saved?.workoutId === workoutId ? { ...empty, ...saved } : empty;
  } catch {
    return empty;
  }
}

/** A finished session whose "keep it?" question has no answer yet. Kept apart from the running workout. */
export interface Ask {
  workoutId: string;
  exercises: PlannedExercise[];
}

export function parseAsk(text: string | null): Ask | null {
  try {
    const saved = JSON.parse(text ?? 'null') as Ask | null;
    return saved?.workoutId && Array.isArray(saved.exercises) ? saved : null;
  } catch {
    return null;
  }
}
