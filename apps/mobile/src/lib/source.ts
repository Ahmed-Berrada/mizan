import { Linking } from 'react-native';

import { notify } from './notify';

/** Sources come from data written by others (untrusted): only open plain https links. */
export function openSource(url: string): void {
  try {
    if (new URL(url).protocol === 'https:') Linking.openURL(url).catch(() => notify('Couldn’t open the source.', 'error'));
  } catch {
    notify('This source isn’t a valid link.', 'error');
  }
}
