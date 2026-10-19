import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { ApiError } from '@/lib/api/api-error';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry only transient failures, never 4xx responses. A request that
      // timed out on a slow connection gets one more try, not two, so the
      // page offers Try again after about 30 seconds rather than 45
      retry: (failureCount, error) =>
        failureCount < (error instanceof ApiError && error.code === 'TIMEOUT' ? 1 : 2) &&
        (!(error instanceof ApiError) || error.isNetworkError || error.status >= 500),
    },
    mutations: {
      retry: false,
    },
  },
});

// React Native has no window focus: coming back to the app counts as focus,
// so pages refresh what went out of date while it was in the background
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const subscription = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
    return () => subscription.remove();
  });
}

/** Refreshes whatever on the mounted screens has gone out of date */
export function refreshStaleQueries() {
  void queryClient.refetchQueries({ type: 'active', stale: true });
}
