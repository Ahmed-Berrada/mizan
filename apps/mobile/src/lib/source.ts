import { Linking } from 'react-native';

import { t } from './i18n';
import { notify } from './notify';

/** Sources come from data written by others (untrusted): only open plain https links. */
export function openSource(url: string): void {
  try {
    if (new URL(url).protocol === 'https:') Linking.openURL(url).catch(() => notify(t('Couldn’t open the source.'), 'error'));
  } catch {
    notify(t('This source isn’t a valid link.'), 'error');
  }
}
