import { setLanguageSource, type Language } from '@mizan/core';
import type { MiddlewareHandler } from 'hono';
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Texts built for a request are in the language of the phone that asks. Kept per request, so two
 * requests in two languages never mix; outside a request (start-up, timers) it's English.
 * Nothing translated is ever stored.
 */
const requests = new AsyncLocalStorage<Language>();
setLanguageSource(() => requests.getStore() ?? 'en');

/** The first language of the header: French, or English for everyone else. */
const languageOf = (header: string | undefined): Language => (/^\s*fr(?![a-z])/i.test(header ?? '') ? 'fr' : 'en');

export const requestLanguage: MiddlewareHandler = (c, next) => requests.run(languageOf(c.req.header('accept-language')), next);
