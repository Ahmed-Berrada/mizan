import { addFrench, setLanguageSource, type Language } from '@mizan/core';

import { FR } from './fr';

/** The phone's language, read once: French, or English for everyone else. */
const phone: Language = (globalThis.navigator?.language ?? Intl.DateTimeFormat().resolvedOptions().locale).toLowerCase().startsWith('fr') ? 'fr' : 'en';
setLanguageSource(() => phone);
addFrench(FR);

export { locale, t, tn } from '@mizan/core';
