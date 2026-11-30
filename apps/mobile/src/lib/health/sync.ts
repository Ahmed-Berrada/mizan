import { addDays, entryTotals, localDate, type MizanEvent } from '@mizan/core';

import { getSetting, setSetting } from '../localdb';
import { record, stableUuid } from '../record';
import { health } from './index';

export interface HealthSettings {
  enabled: boolean;
  /** Also write my weigh-ins and meals to the health store. */
  write: boolean;
}

export async function healthSettings(): Promise<HealthSettings> {
  return { enabled: (await getSetting('health.enabled')) === '1', write: (await getSetting('health.write')) === '1' };
}

export async function setHealthSettings(s: HealthSettings): Promise<void> {
  await setSetting('health.enabled', s.enabled ? '1' : '0');
  await setSetting('health.write', s.write ? '1' : '0');
}

export interface ImportResult {
  weights: number;
  days: number;
}

/**
 * Pull weights (since the last import, first time 90 days) and the last 7 days of steps,
 * active energy and sleep. Event ids are derived from the samples, so this is idempotent.
 */
export async function importFromHealth(now: Date = new Date()): Promise<ImportResult | null> {
  const settings = await healthSettings();
  if (!settings.enabled || !health.source || !(await health.available())) return null;
  const source = health.source;
  const last = await getSetting('health.lastImport');
  const from = last ? new Date(new Date(last).getTime() - 2 * 86_400_000) : new Date(now.getTime() - 90 * 86_400_000);

  let weights = 0;
  for (const w of await health.readWeights(from, now)) {
    if (w.fromMizan || w.kg < 20 || w.kg > 400) continue;
    await record({ type: 'weight', payload: { kg: w.kg, source } }, w.at, await stableUuid(`${source}:weight:${w.id}`));
    weights += 1;
  }

  const today = localDate(now);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  let days = 0;
  for (const d of await health.readDaily(dates)) {
    if (d.steps === null && d.activeKcal === null && d.sleepMinutes === null) continue;
    const id = await stableUuid(`${source}:day:${d.date}:${d.steps}:${d.activeKcal}:${d.sleepMinutes}`);
    await record({ type: 'health_day', payload: { ...d, source, sleepMinutes: d.sleepMinutes === null ? null : Math.min(d.sleepMinutes, 1440) } }, now, id);
    days += 1;
  }
  await setSetting('health.lastImport', now.toISOString());
  return { weights, days };
}

/** Write a just-recorded weigh-in or meal to the health store when export is on. Best effort. */
export async function exportToHealth(event: MizanEvent): Promise<void> {
  const settings = await healthSettings();
  if (!settings.enabled || !settings.write || !health.source) return;
  try {
    if (event.type === 'weight' && (event.payload.source ?? 'manual') === 'manual') {
      await health.writeWeight(event.payload.kg, new Date(event.occurredAt));
    } else if (event.type === 'food_entry') {
      // Only the first version of an entry is exported; edits would duplicate the meal there.
      const key = `health.meal.${event.payload.entryId}`;
      if (await getSetting(key)) return;
      await setSetting(key, '1');
      const { food, grams, meal } = event.payload;
      await health.writeMeal(entryTotals({ grams, food }), food.name, meal, new Date(event.occurredAt));
    }
  } catch {
    // Health export must never block logging; the event is already saved in Mizan.
  }
}
