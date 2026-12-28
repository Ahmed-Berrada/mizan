/** The tests read the app in English, whatever the language of the machine. */
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { ...globalThis.navigator, language: 'en-US' } });
