import { localDate } from '@mizan/core';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Today's date, kept right when the app comes back the next day or stays open past midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDate(new Date()));
  const refresh = useCallback(() => setToday(localDate(new Date())), []);
  useEffect(() => {
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh]);
  useFocusEffect(refresh);
  return today;
}
