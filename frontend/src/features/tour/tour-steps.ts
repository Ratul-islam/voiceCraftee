import type { TourTargetId } from './tour.store';

export interface TourStep {
  id: string;
  /** What it points at; without one, the card sits in the middle */
  target?: TourTargetId;
  title: string;
  body: string;
}

/** The first-time tour: a welcome, four stops on the real screen, and a way to begin */
export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to voiceCraftee',
    body: 'A quick look around: four stops, about twenty seconds.',
  },
  {
    id: 'import',
    target: 'import',
    title: 'Add something to hear',
    body: 'A PDF, a web link, a photo of a page or some text. It’s read aloud and kept here on your Soundshelf.',
  },
  {
    id: 'explore',
    target: 'tab-explore',
    title: 'Explore',
    body: 'Free classic books, and stories and clips from other listeners, ready to play.',
  },
  {
    id: 'studio',
    target: 'tab-studio',
    title: 'Studio',
    body: 'Write a script, pick the voices, and make voiceovers, MP3s and subtitles for your videos.',
  },
  {
    id: 'profile',
    target: 'profile',
    title: 'Your account',
    body: 'Your plan, voices, downloads and settings. You can take this tour again from here.',
  },
  {
    id: 'done',
    title: 'You’re all set',
    body: 'Start with something you’d like to hear, or pick a free classic.',
  },
];

/** The stops with something to point at, for "2 of 4" */
export const TOUR_STOPS = TOUR_STEPS.filter((s) => s.target).length;
