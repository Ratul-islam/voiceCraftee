import { api } from '@/lib/api/client';

/** Each kind has its own switch, and its own channel in Android's settings */
export type NotificationKind = 'offers' | 'updates' | 'reminders' | 'community';

export interface InboxItem {
  id: string;
  kind: NotificationKind;
  /** What it's about, e.g. "export-ready", "campaign" */
  topic: string;
  title: string;
  body: string;
  /** Where a tap goes: a path in the app or a web page */
  url: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface InboxPage {
  items: InboxItem[];
  unreadCount: number;
  /** Pass as `before` for the next page; null at the end */
  nextBefore: string | null;
}

export type NotificationSettings = Record<NotificationKind, boolean>;

export const notificationsApi = {
  inbox: (before?: string) =>
    api.get<InboxPage>(`/notifications${before ? `?before=${encodeURIComponent(before)}` : ''}`, { auth: true }).then((r) => r.data),
  /** All of them when no ids are given */
  markRead: (ids?: string[]) => api.post<{ unreadCount: number }>('/notifications/read', ids ? { ids } : {}, { auth: true }).then((r) => r.data),
  opened: (id: string) => api.post(`/notifications/${id}/opened`, undefined, { auth: true }),
  saveDevice: (token: string, platform: 'android' | 'ios') => api.post('/notifications/devices', { token, platform }, { auth: true }),
  forgetDevice: (token: string) => api.post('/notifications/devices/forget', { token }, { auth: true, timeoutMs: 5_000 }),
  settings: () => api.get<NotificationSettings>('/notifications/settings', { auth: true }).then((r) => r.data),
  saveSettings: (changes: Partial<NotificationSettings>) =>
    api.put<NotificationSettings>('/notifications/settings', changes, { auth: true }).then((r) => r.data),
};
