import { addFrench, language, setLanguageSource, type Language } from '@mizan/core';

import { FR } from './fr';
import { FR_SESSION } from './fr.session';
import { FR_WATCH } from './fr.watch';
import { FR_EXO } from './fr.exo';
import { FR as FOOD } from './fr.food2';
import { FR_CARE } from './fr.care';
import { FR_MILON } from './fr.milon';
import { FR_PUSH } from './fr.push';
import { FR_SCAN } from './fr.scan';
import { FR_JOURNAL } from './fr.journal';

/** The phone's language, read once: French, or English for everyone else. */
const phone: Language = (globalThis.navigator?.language ?? Intl.DateTimeFormat().resolvedOptions().locale).toLowerCase().startsWith('fr') ? 'fr' : 'en';
setLanguageSource(() => phone);
addFrench(FR);
addFrench(FR_SESSION);
addFrench(FR_WATCH);
addFrench(FR_EXO);
addFrench(FOOD);
addFrench(FR_CARE);
addFrench(FR_MILON);
addFrench(FR_PUSH);
addFrench(FR_SCAN);
addFrench(FR_JOURNAL);

export { language, locale, t, tn } from '@mizan/core';

/** Marks an English text kept in a table: it is passed to `t` when shown, not when the module loads. */
export const msg = <T extends string>(en: T): T => en;

/** A number as written: French puts a comma before the decimals. */
export const num = (value: number | string): string => (language() === 'fr' ? String(value).replace('.', ',') : String(value));
