import { Appearance } from 'react-native';

import { loadAppearance } from './settings';

if ('serviceWorker' in navigator && window.isSecureContext) {
  // This code loads after the page's own load event: register right away.
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  // Once the app is open and quiet, store the exercise figures for the gym's basement.
  const chosen = loadAppearance();
  const scheme = chosen === 'light' || chosen === 'dark' ? chosen : Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
  setTimeout(() => void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ figures: scheme })), 8000);
}
