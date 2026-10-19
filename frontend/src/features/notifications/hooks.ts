import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { NotificationResponse } from 'expo-notifications';
import { useEffect } from 'react';

import { useAuthStore } from '@/features/auth/store/auth.store';
import { secureStorage } from '@/lib/storage/secure-storage';

import { notificationsApi, type InboxPage, type NotificationSettings } from './api/notifications.api';
import { askOnce, loadNotifications, openNotificationLink, pushAvailable, registerThisPhone } from './lib/push';

export const inboxKey = ['notifications', 'inbox'] as const;
const settingsKey = ['notifications', 'settings'] as const;

// Shown in the app already while it's open (the MP3 saves with its own message): no banner on top
const QUIET_IN_APP = new Set(['export-ready']);
const FIRST_DAY_KEY = 'notifications.firstDay';

export function useInbox() {
  return useInfiniteQuery({
    queryKey: inboxKey,
    queryFn: ({ pageParam }) => notificationsApi.inbox(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
}

export const useUnreadCount = () => useInbox().data?.pages[0]?.unreadCount ?? 0;

/** Clears the unread count; the rows keep their dots until the inbox loads again, so what's new stays visible this time */
export function useMarkAllRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.markRead(),
    onSuccess: () =>
      client.setQueryData<InfiniteData<InboxPage>>(inboxKey, (old) =>
        old ? { ...old, pages: old.pages.map((p, i) => (i === 0 ? { ...p, unreadCount: 0 } : p)) } : old,
      ),
  });
}

/** A tap on a notification (in the inbox or the phone's shade): counted as opened, then wherever it points */
export function useOpenNotification() {
  const client = useQueryClient();
  return (id: string, url: string | null) => {
    void notificationsApi
      .opened(id)
      .then(() => client.invalidateQueries({ queryKey: inboxKey }))
      .catch(() => {});
    openNotificationLink(url);
  };
}

export function useNotificationSettings() {
  return useQuery({ queryKey: settingsKey, queryFn: notificationsApi.settings });
}

/** Optimistic, so a switch moves at once; put back if saving fails */
export function useSaveNotificationSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: notificationsApi.saveSettings,
    onMutate: (changes) => {
      const previous = client.getQueryData<NotificationSettings>(settingsKey);
      if (previous) client.setQueryData(settingsKey, { ...previous, ...changes });
      return { previous };
    },
    onError: (_e, _changes, context) => {
      if (context?.previous) client.setQueryData(settingsKey, context.previous);
    },
    onSuccess: (settings) => client.setQueryData(settingsKey, settings),
  });
}

/**
 * While signed in: keeps the server told where this phone is, shows
 * notifications that arrive while the app is open, and follows taps on them
 * (also the one that opened the app). On a later day than the first, asks once
 * whether notifications are welcome.
 */
export function useNotificationSetup() {
  const userId = useAuthStore((s) => s.user?.id);
  const client = useQueryClient();
  const open = useOpenNotification();

  useEffect(() => {
    if (!userId || !pushAvailable) return;
    let stopped = false;
    const subscriptions: { remove: () => void }[] = [];
    const handled = new Set<string>();
    const follow = (response: NotificationResponse) => {
      const key = response.notification.request.identifier;
      if (handled.has(key)) return;
      handled.add(key);
      const data = response.notification.request.content.data as { id?: string; url?: string } | undefined;
      if (data?.id) open(data.id, data.url || null);
    };

    void (async () => {
      const N = await loadNotifications();
      if (stopped) return;
      N.setNotificationHandler({
        handleNotification: async (notification) => {
          const quiet = QUIET_IN_APP.has(String(notification.request.content.data?.topic ?? ''));
          return { shouldShowBanner: !quiet, shouldShowList: true, shouldPlaySound: !quiet, shouldSetBadge: false };
        },
      });
      subscriptions.push(
        N.addNotificationReceivedListener(() => void client.invalidateQueries({ queryKey: inboxKey })),
        N.addNotificationResponseReceivedListener(follow),
        // Android can replace a phone's token; the server needs the new one
        N.addPushTokenListener(() => void registerThisPhone().catch(() => {})),
      );
      // The tap that opened the app
      const last = await N.getLastNotificationResponseAsync();
      if (last && !stopped) {
        follow(last);
        await N.clearLastNotificationResponseAsync();
      }
      await registerThisPhone().catch(() => {});

      const today = new Date().toISOString().slice(0, 10);
      const firstDay = await secureStorage.get(FIRST_DAY_KEY);
      if (!firstDay) await secureStorage.set(FIRST_DAY_KEY, today);
      else if (firstDay !== today && !stopped) await askOnce();
    })().catch(() => {});

    return () => {
      stopped = true;
      subscriptions.forEach((s) => s.remove());
    };
    // Once per account signed in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
}
