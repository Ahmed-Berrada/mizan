export interface LiveState {
  workoutId: string;
  /** When the rest ends, as a time: it keeps running while the phone is locked or the app closed. */
  rest: { endsAt: number; seconds: number } | null;
  /** A drop set asked for, or started (headId = its first step). */
  drop: { exerciseId: string; headId: string | null } | null;
  /** Exercises whose programmed drop set I turned into a normal set today. */
  noDrop: string[];
}

/** The stored state, if it belongs to this workout. */
export function parseLive(text: string | null, workoutId: string): LiveState {
  const empty: LiveState = { workoutId, rest: null, drop: null, noDrop: [] };
  try {
    const saved = JSON.parse(text ?? 'null') as LiveState | null;
    return saved?.workoutId === workoutId ? { ...empty, ...saved } : empty;
  } catch {
    return empty;
  }
}
