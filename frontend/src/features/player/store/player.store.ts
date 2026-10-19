import { create } from 'zustand';

import type { CastMember, DocumentSummary, Lang, ReaderChunk } from '@/features/library/types';
import type { VoiceTier } from '@/features/voices/api/voices.api';
import { perLanguage } from '@/lib/languages';

import type { PlayingAudio } from '../lib/sync';

export type PlayerStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Where the playing part's audio came from */
export type AudioSource = 'server' | 'device' | 'phone' | 'download';

/** A one-off message for the listener (shown as a toast), e.g. after switching to the phone voice */
export interface PlayerNotice {
  message: string;
}

/** The voice reading ran out of minutes: playback waits for the listener to choose how to go on */
export interface MinutesUp {
  language: Lang;
  tier: 'natural' | 'expressive';
  /** The voice that ran out, to name it */
  voiceId: string;
  /** The phone's own voice can carry on (its speech engine works) */
  phoneVoice: boolean;
  /** Natural voices can be downloaded to this phone, where they're free */
  offerOnDevice: boolean;
}

export interface PlayerState {
  status: PlayerStatus;
  error: string | null;
  /** Machine-readable code of `error`, e.g. VOICE_MISSING */
  errorCode: string | null;
  notice: PlayerNotice | null;
  /** Out of minutes: asks whether to get more or carry on with the phone's voice */
  minutesUp: MinutesUp | null;
  documentId: string | null;
  document: DocumentSummary | null;
  chunks: ReaderChunk[];
  /** Characters with lines, and who reads each; empty when one voice reads everything */
  cast: CastMember[];
  /** Voice actually used per language (server-resolved) */
  voices: Record<Lang, string>;
  /** Whether those voices can take emotions */
  expressive: Record<Lang, boolean>;
  /** Those voices' levels; "phone" voices are voiced on this device */
  tiers: Record<Lang, VoiceTier>;
  /** Voice the listener picked for this document */
  voiceId: string | null;
  /** Where the current chunk's audio came from, e.g. "device" for Natural voices made on this phone */
  source: AudioSource | null;
  /** The audio in the player and its timing; null while a part is loading */
  playing: PlayingAudio | null;
  /** The voice being switched to, until its first audio plays */
  switchingTo: string | null;
  chunkIndex: number;
  /** Media position inside the current chunk */
  positionMs: number;
  isPlaying: boolean;
  isBuffering: boolean;
  speed: number;
  /** Epoch ms when the sleep timer pauses playback */
  sleepAt: number | null;
  finished: boolean;
}

export const initialPlayerState: PlayerState = {
  status: 'idle',
  error: null,
  errorCode: null,
  notice: null,
  minutesUp: null,
  documentId: null,
  document: null,
  chunks: [],
  cast: [],
  // Replaced by the server's choices as soon as a document opens
  voices: perLanguage(() => ''),
  expressive: perLanguage(() => false),
  tiers: perLanguage(() => 'natural'),
  voiceId: null,
  source: null,
  playing: null,
  switchingTo: null,
  chunkIndex: 0,
  positionMs: 0,
  isPlaying: false,
  isBuffering: false,
  speed: 1,
  sleepAt: null,
  finished: false,
};

export const usePlayerStore = create<PlayerState>()(() => initialPlayerState);

/** Length of a chunk: real once voiced, estimated before */
export const chunkDuration = (c: ReaderChunk) => c.durationMs ?? c.estimatedMs;

export function timeline(chunks: ReaderChunk[]) {
  const starts: number[] = [];
  let total = 0;
  for (const c of chunks) {
    starts.push(total);
    total += chunkDuration(c);
  }
  return { starts, total };
}

/** Global position across the whole document */
export function globalPosition(state: Pick<PlayerState, 'chunks' | 'chunkIndex' | 'positionMs'>) {
  const { starts, total } = timeline(state.chunks);
  return { positionMs: (starts[state.chunkIndex] ?? 0) + state.positionMs, totalMs: total };
}

export function locate(chunks: ReaderChunk[], globalMs: number) {
  const { starts, total } = timeline(chunks);
  const clamped = Math.max(0, Math.min(globalMs, Math.max(total - 1, 0)));
  let index = 0;
  while (index < chunks.length - 1 && starts[index + 1] <= clamped) index++;
  return { index, offsetMs: clamped - (starts[index] ?? 0) };
}
