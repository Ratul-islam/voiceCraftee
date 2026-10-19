import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

import { TOUR_STEPS } from './tour-steps';

export type TourTargetId = 'import' | 'tab-explore' | 'tab-studio' | 'profile';

export interface TourRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TourState {
  /** The step on screen, or null when the tour isn't running */
  step: number | null;
  start: () => void;
  next: () => void;
  stop: () => void;
}

export const useTour = create<TourState>()((set, get) => ({
  step: null,
  start: () => set({ step: 0 }),
  next: () => {
    const { step } = get();
    if (step === null) return;
    set({ step: step + 1 < TOUR_STEPS.length ? step + 1 : null });
  },
  stop: () => set({ step: null }),
}));

// What the tour points at, measured where it is on screen at the moment of each stop
type Measure = () => Promise<TourRect | null>;
const targets = new Map<TourTargetId, Measure>();

export function registerTourTarget(id: TourTargetId, measure: Measure) {
  targets.set(id, measure);
  return () => {
    if (targets.get(id) === measure) targets.delete(id);
  };
}

export function measureTourTarget(id: TourTargetId) {
  return targets.get(id)?.() ?? Promise.resolve(null);
}

// Shown once per account on this phone, and only to accounts made in the last few days,
// so people who already know the app don't get it after updating
const NEW_ACCOUNT_MS = 3 * 24 * 60 * 60_000;
const seenKey = (userId: string) => `tour.seen.${userId.replace(/[^A-Za-z0-9._-]/g, '')}`;

export function shouldOfferTour(user: { id: string; createdAt: string }) {
  if (Date.now() - Date.parse(user.createdAt) > NEW_ACCOUNT_MS) return false;
  try {
    return !SecureStore.getItem(seenKey(user.id));
  } catch {
    return false;
  }
}

export function markTourSeen(userId: string) {
  try {
    SecureStore.setItem(seenKey(userId), '1');
  } catch {
    // Not saved: at worst it's offered once more
  }
}
