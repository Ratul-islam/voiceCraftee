import { api } from '@/lib/api/client';

export type ProblemReason = 'offensive' | 'sexual' | 'dangerous' | 'wrong' | 'other';

export const PROBLEM_REASONS: { id: ProblemReason; label: string }[] = [
  { id: 'offensive', label: 'Offensive or hateful' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'dangerous', label: 'Dangerous or violent' },
  { id: 'wrong', label: 'Wrong words or bad audio' },
  { id: 'other', label: 'Something else' },
];

/** The line a report is about; empty when it's reported from Profile */
export interface ProblemTarget {
  documentId?: string;
  chunkIndex?: number;
  voiceId?: string;
  text?: string;
}

export interface ProblemReportItem {
  id: string;
  reason: ProblemReason;
  note: string | null;
  text: string | null;
  chunkIndex: number | null;
  voiceId: string | null;
  documentTitle: string | null;
  email: string;
  createdAt: string;
}

const auth = { auth: true } as const;

export const problemReportsApi = {
  report: (body: ProblemTarget & { reason: ProblemReason; note?: string }) => api.post<null>('/problem-reports', body, auth),
  open: () => api.get<{ items: ProblemReportItem[] }>('/problem-reports', auth).then((r) => r.data.items),
  resolve: (id: string) => api.post<null>(`/problem-reports/${id}/resolve`, undefined, auth),
};
