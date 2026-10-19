import { useEffect } from 'react';

import { useAuthStore } from '@/features/auth/store/auth.store';

import { markTourSeen, shouldOfferTour, useTour } from './tour.store';

// The shelf has settled and the sign-in screens have slid away
const START_DELAY_MS = 700;

/** Starts the tour the first time a new account reaches the shelf, once `ready` (the shelf has loaded) */
export function useFirstRunTour(ready: boolean) {
  const id = useAuthStore((s) => s.user?.id);
  const createdAt = useAuthStore((s) => s.user?.createdAt);

  useEffect(() => {
    if (!ready || !id || !createdAt || !shouldOfferTour({ id, createdAt })) return;
    const timer = setTimeout(() => {
      // Marked when it starts, so leaving halfway doesn't bring it back every launch
      markTourSeen(id);
      useTour.getState().start();
    }, START_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, id, createdAt]);
}
