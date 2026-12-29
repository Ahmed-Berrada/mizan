import { z } from 'zod';

/**
 * Everything the phone records is an event with a client-generated id, so syncing is
 * idempotent: sending the same event twice changes nothing. New types are added here and
 * validated identically on the phone and on the server.
 */
const barcode = z.string().regex(/^\d{6,14}$/);

const scan = z.object({
  type: z.literal('scan'),
  payload: z.object({
    code: barcode,
    source: z.enum(['camera', 'search', 'manual']),
  }),
});

export const HEALTH_SOURCES = ['apple_health', 'health_connect'] as const;
const source = z.enum(['manual', ...HEALTH_SOURCES]);

const weight = z.object({
  type: z.literal('weight'),
  payload: z.object({ kg: z.number().min(20).max(400), source: source.optional() }),
});

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const grams = z.number().positive().max(5000);
const nutrient = z.number().min(0).max(1000).nullable();

/** Nutrients are copied into the entry so the log never changes when product data is fixed later. */
export const loggedFoodSchema = z.object({
  code: barcode.nullable(),
  name: z.string().trim().min(1).max(200),
  brand: z.string().max(100).nullable(),
  per100g: z.object({
    kcal: z.number().min(0).max(1000),
    protein: nutrient,
    carbs: nutrient,
    fat: nutrient,
    fiber: nutrient,
    sugars: nutrient,
    satFat: nutrient,
    salt: nutrient,
  }),
  nova: z.number().int().min(1).max(4).nullable(),
  score: z.number().int().min(0).max(100).nullable(),
});
export type LoggedFood = z.infer<typeof loggedFoodSchema>;

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = (typeof MEALS)[number];

const foodEntry = z.object({
  type: z.literal('food_entry'),
  /** Same entryId again = an edit; the latest event wins. */
  payload: z.object({ entryId: z.uuid(), date: localDate, meal: z.enum(MEALS), grams, food: loggedFoodSchema }),
});

const foodEntryDelete = z.object({
  type: z.literal('food_entry_delete'),
  payload: z.object({ entryId: z.uuid() }),
});

const targets = z.object({
  type: z.literal('targets'),
  payload: z.object({
    kcal: z.number().int().min(800).max(6000),
    protein: z.number().int().min(0).max(500),
    carbs: z.number().int().min(0).max(1000),
    fat: z.number().int().min(0).max(400),
    /** Why the targets changed, e.g. "weekly check-in". */
    reason: z.string().max(200).optional(),
  }),
});

/** Explicit day status wins over the automatic incomplete-day detection. */
const dayStatus = z.object({
  type: z.literal('day_status'),
  payload: z.object({
    date: localDate,
    status: z.enum(['complete', 'incomplete']),
    /** "I ate nothing": without it, an empty day stays incomplete instead of counting as 0 kcal. */
    fasted: z.boolean().optional(),
  }),
});

/** "This product's data is wrong": kept for my own corrections and for later reporting upstream. */
const correction = z.object({
  type: z.literal('correction'),
  payload: z.object({
    code: barcode,
    note: z.string().trim().min(1).max(500),
    /** Values read from the label, per 100 g; they replace the source data for this product. */
    values: z
      .object({
        kcal: z.number().min(0).max(1000),
        protein: z.number().min(0).max(100),
        carbs: z.number().min(0).max(100),
        sugars: z.number().min(0).max(100),
        fat: z.number().min(0).max(100),
        satFat: z.number().min(0).max(100),
        fiber: z.number().min(0).max(100),
        salt: z.number().min(0).max(100),
      })
      .partial()
      .optional(),
  }),
});

/** Used for the starting expenditure guess before there's enough data of my own. */
const profile = z.object({
  type: z.literal('profile'),
  payload: z.object({
    sex: z.enum(['male', 'female']),
    birthYear: z.number().int().min(1900).max(2100),
    heightCm: z.number().min(100).max(250),
    /** Activity multiplier for the starting guess: 1.2 sedentary … 1.9 very active. */
    activity: z.number().min(1.1).max(2.2),
  }),
});

/**
 * Weekly rate of weight change I'm aiming for (kg/week, negative = loss). A lean bulk is set as
 * a share of body weight, so the rate follows my weight; it stops at `targetKg`.
 */
const goal = z.object({
  type: z.literal('goal'),
  payload: z.object({
    ratePerWeekKg: z.number().min(-1.5).max(1),
    ratePercent: z.number().min(0).max(1).optional(),
    targetKg: z.number().min(20).max(400).optional(),
  }),
});

const exerciseId = z.string().regex(/^[\w-]{1,100}$/);

/** One set. Same setId again = an edit; latest wins. */
const workoutSet = z.object({
  type: z.literal('workout_set'),
  payload: z.object({
    workoutId: z.uuid(),
    setId: z.uuid(),
    exerciseId,
    weightKg: z.number().min(0).max(1000),
    reps: z.number().int().min(0).max(200),
    /** Reps in reserve: how many more reps were possible, by halves. null = not noted. Shown as RPE (10 − this). */
    rir: z.number().multipleOf(0.5).min(0).max(10).nullable(),
    warmup: z.boolean(),
    /** The routine being followed, so an unfinished workout can be resumed with its plan. */
    routineId: z.uuid().nullable().optional(),
    /** Lighter step of a drop set: the setId of its first step. The whole drop set is one hard set. */
    dropOf: z.uuid().optional(),
  }),
});

/** How an exercise went in one workout. Latest wins; an empty text removes the note. */
const exerciseNote = z.object({
  type: z.literal('exercise_note'),
  payload: z.object({ workoutId: z.uuid(), exerciseId, text: z.string().trim().max(500) }),
});

/** My standing note on an exercise ("seat at 4"), shown every time. Latest wins; empty removes it. */
const exerciseMemo = z.object({
  type: z.literal('exercise_memo'),
  payload: z.object({ exerciseId, text: z.string().trim().max(500) }),
});

const setDelete = z.object({ type: z.literal('set_delete'), payload: z.object({ setId: z.uuid() }) });

const workoutFinish = z.object({
  type: z.literal('workout_finish'),
  payload: z.object({ workoutId: z.uuid(), name: z.string().trim().min(1).max(100), routineId: z.uuid().nullable() }),
});

export const plannedExerciseSchema = z.object({
  exerciseId,
  sets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  /** Done back to back with the next exercise of the list. */
  superset: z.boolean().optional(),
  /** The last set is a drop set. */
  dropSet: z.boolean().optional(),
  restSeconds: z.number().int().min(0).max(900).optional(),
});
export type PlannedExercise = z.infer<typeof plannedExerciseSchema>;

export const routineSchema = z.object({
  routineId: z.uuid(),
  name: z.string().trim().min(1).max(100),
  exercises: z.array(plannedExerciseSchema).min(1).max(20),
});
export type Routine = z.infer<typeof routineSchema>;

/** The exercises of one live workout, in order, so nothing is lost when the app closes. Latest wins. */
const workoutPlan = z.object({
  type: z.literal('workout_plan'),
  payload: z.object({ workoutId: z.uuid(), routineId: z.uuid().nullable(), exercises: z.array(plannedExerciseSchema).max(30) }),
});

const routine = z.object({ type: z.literal('routine'), payload: routineSchema });
const routineDelete = z.object({ type: z.literal('routine_delete'), payload: z.object({ routineId: z.uuid() }) });

/** I opened a suggested alternative: data for learning which swaps I actually accept. */
const alternativeOpened = z.object({
  type: z.literal('alternative_opened'),
  payload: z.object({ from: barcode, to: barcode, store: z.string().max(30).nullable() }),
});

/** Daily totals imported from Apple Health / Health Connect (latest import per day wins). */
const healthDay = z.object({
  type: z.literal('health_day'),
  payload: z.object({
    date: localDate,
    source: z.enum(HEALTH_SOURCES),
    steps: z.number().int().min(0).max(200_000).nullable(),
    activeKcal: z.number().min(0).max(20_000).nullable(),
    sleepMinutes: z.number().min(0).max(1440).nullable(),
    restingHr: z.number().min(20).max(220).nullable().optional(),
    /** Falling asleep and waking up, for regularity. */
    sleepStart: z.iso.datetime({ offset: true }).nullable().optional(),
    sleepEnd: z.iso.datetime({ offset: true }).nullable().optional(),
  }),
});

/** A workout recorded by the watch. Same start again = the same workout sent twice; latest wins. */
const watchWorkout = z.object({
  type: z.literal('watch_workout'),
  payload: z.object({
    startedAt: z.iso.datetime({ offset: true }),
    endedAt: z.iso.datetime({ offset: true }),
    kind: z.string().trim().min(1).max(100),
    activeKcal: z.number().min(0).max(20_000).nullable(),
    averageHr: z.number().min(20).max(250).nullable(),
    maxHr: z.number().min(20).max(250).nullable(),
  }),
});

const waist = z.object({ type: z.literal('waist'), payload: z.object({ cm: z.number().min(40).max(200) }) });

/** A progress photo: the image itself stays in the server's encrypted vault, under this id. */
const bodyPhoto = z.object({ type: z.literal('body_photo'), payload: z.object({ photoId: z.uuid(), date: localDate }) });
const bodyPhotoDelete = z.object({ type: z.literal('body_photo_delete'), payload: z.object({ photoId: z.uuid() }) });

/** A cosmetic I use. Same productId again = an edit; latest wins. */
export const careProductSchema = z.object({
  productId: z.uuid(),
  code: barcode.nullable(),
  name: z.string().trim().min(1).max(200),
  brand: z.string().max(100).nullable(),
  /** The list as printed on the pack; null = not entered yet, so no verdict. */
  ingredients: z.string().max(10_000).nullable(),
  ingredientsFrom: z.enum(['database', 'pasted', 'photo']).nullable(),
  /** false = scanned or corrected only, not on my shelf. */
  onShelf: z.boolean(),
});
export type CareProduct = z.infer<typeof careProductSchema>;
const careProduct = z.object({ type: z.literal('care_product'), payload: careProductSchema });
const careProductDelete = z.object({ type: z.literal('care_product_delete'), payload: z.object({ productId: z.uuid() }) });

/** I read this alert. */
const watchRead = z.object({ type: z.literal('watch_read'), payload: z.object({ alertId: z.string().min(1).max(100) }) });

/** A home recipe: ingredients are food snapshots, like journal entries. */
export const recipeSchema = z.object({
  recipeId: z.uuid(),
  name: z.string().trim().min(1).max(100),
  ingredients: z.array(z.object({ food: loggedFoodSchema, grams })).min(1).max(50),
  /** Weight of the finished dish (water lost or absorbed while cooking); null = sum of ingredients. */
  cookedWeightG: z.number().positive().max(20_000).nullable(),
  servings: z.number().int().min(1).max(50),
});
export type Recipe = z.infer<typeof recipeSchema>;

const recipe = z.object({ type: z.literal('recipe'), payload: recipeSchema });
const recipeDelete = z.object({ type: z.literal('recipe_delete'), payload: z.object({ recipeId: z.uuid() }) });

/** Star a food for one-tap logging; `on: false` removes it. */
const favourite = z.object({
  type: z.literal('favourite'),
  payload: z.object({ food: loggedFoodSchema, grams, on: z.boolean() }),
});

export const eventSchema = z
  .object({
    id: z.uuid(),
    occurredAt: z.iso.datetime({ offset: true }),
  })
  .and(z.discriminatedUnion('type', [
      scan,
      weight,
      foodEntry,
      foodEntryDelete,
      targets,
      dayStatus,
      correction,
      profile,
      goal,
      workoutSet,
      setDelete,
      workoutFinish,
      routine,
      routineDelete,
      alternativeOpened,
      healthDay,
      recipe,
      recipeDelete,
      favourite,
      workoutPlan,
      exerciseNote,
      exerciseMemo,
      watchWorkout,
      waist,
      bodyPhoto,
      bodyPhotoDelete,
      careProduct,
      careProductDelete,
      watchRead,
    ]));

export type MizanEvent = z.infer<typeof eventSchema>;
export type EventType = MizanEvent['type'];

export const MAX_EVENTS_PER_BATCH = 500;

export const eventBatchSchema = z.object({
  events: z.array(eventSchema).min(1).max(MAX_EVENTS_PER_BATCH),
});

/**
 * Batch envelope checked first; each event is then validated on its own, so one event the
 * server doesn't understand (an older server, a bug) can't block the rest of the sync.
 */
export const looseEventBatchSchema = z.object({
  events: z.array(z.unknown()).min(1).max(MAX_EVENTS_PER_BATCH),
});

export function splitValidEvents(events: unknown[]): { valid: MizanEvent[]; rejected: string[] } {
  const valid: MizanEvent[] = [];
  const rejected: string[] = [];
  for (const e of events) {
    const parsed = eventSchema.safeParse(e);
    if (parsed.success) valid.push(parsed.data);
    else {
      const id = (e as { id?: unknown } | null)?.id;
      rejected.push(typeof id === 'string' ? id.slice(0, 64) : '');
    }
  }
  return { valid, rejected };
}
