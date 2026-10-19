import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

import { refreshStaleQueries } from './query-client';

/**
 * Tabs and pages stay mounted under whatever opens on top of them, so their
 * data doesn't reload by itself. Coming back to one refreshes what has gone
 * out of date (never on the first visit, which loads anyway, and never while
 * another page is opening, so it doesn't slow that page on a weak connection).
 */
export function useRefreshOnFocus() {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      refreshStaleQueries();
    }, []),
  );
}
