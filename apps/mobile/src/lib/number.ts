import { t } from './i18n';

/** Reading numbers typed by hand: the screens keep the text and only convert on save. */

export interface NumberRules {
  min?: number;
  max?: number;
  /** Strictly more than zero. */
  positive?: boolean;
  integer?: boolean;
  /** An empty field is fine and reads as null. */
  optional?: boolean;
}

export interface NumberCheck {
  value: number | null;
  error: string | null;
}

/** Accepts a comma or a dot as decimal separator; anything else is not a number. */
export function parseNumber(text: string): number | null {
  const t = text.trim();
  if (!/^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return null;
  return Number(t.replace(',', '.'));
}

function rangeError({ min, max }: NumberRules): string {
  if (min !== undefined && max !== undefined) return t('Must be between {min} and {max}', { min, max });
  return min !== undefined ? t('Must be at least {min}', { min }) : t('Must be at most {max}', { max: max ?? '' });
}

export function checkNumber(text: string, rules: NumberRules = {}): NumberCheck {
  const fail = (error: string): NumberCheck => ({ value: null, error });
  if (text.trim() === '') return rules.optional ? { value: null, error: null } : fail(t('Required'));
  const value = parseNumber(text);
  if (value === null) return fail(t('Enter a number'));
  if (rules.integer && !Number.isInteger(value)) return fail(t('Whole number only'));
  if (rules.positive && value <= 0) return fail(t('Must be more than 0'));
  if ((rules.min !== undefined && value < rules.min) || (rules.max !== undefined && value > rules.max)) return fail(rangeError(rules));
  return { value, error: null };
}
