import { router } from 'expo-router';

import { Body, Button } from './ui';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/i18n';

interface Props {
  /** The text being searched; nothing shows under two characters. */
  query: string;
  isFetching: boolean;
  error: unknown;
  count: number | undefined;
  onRetry: () => unknown;
}

/** Loading, server errors and "nothing found" under a product search. */
export function SearchStatus({ query, isFetching, error, count, onRetry }: Props) {
  if (query.length < 2) return null;
  if (isFetching) return <Body muted>{t('Searching…')}</Body>;
  if (error) {
    const locked = error instanceof ApiError && error.locked;
    const offline = error instanceof ApiError && error.offline;
    return (
      <>
        <Body muted>{locked ? t('The server is locked after a restart.') : offline ? t('Search needs the server.') : t('Search failed on the server.')}</Body>
        {locked ? <Button label={t('Unlock')} kind="secondary" onPress={() => router.push('/unlock')} /> : null}
        <Button label={t('Retry')} kind="secondary" onPress={onRetry} />
      </>
    );
  }
  return count === 0 ? <Body muted>{t('No product found.')}</Body> : null;
}
