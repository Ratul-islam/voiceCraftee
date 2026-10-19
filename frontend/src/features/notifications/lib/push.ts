import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { Linking, Platform } from 'react-native';

import { secureStorage } from '@/lib/storage/secure-storage';

import { notificationsApi, type NotificationKind } from '../api/notifications.api';

type NotificationsModule = typeof import('expo-notifications');

/**
 * Builds from before notifications were added don't have them: importing
 * expo-notifications there would crash, so it's only loaded when it's in the build
 */
export const pushAvailable = Platform.OS !== 'web' && requireOptionalNativeModule('ExpoNotificationsEmitter') != null;

let loaded: Promise<NotificationsModule> | null = null;
export const loadNotifications = () => (loaded ??= import('expo-notifications'));

/** One Android channel per kind, so a listener can also silence one kind in their phone's settings */
const CHANNELS: Record<NotificationKind, { name: string; description: string; high?: boolean }> = {
  updates: { name: 'Ready and account', description: 'An MP3 or a long import is ready, minutes running low, your plan', high: true },
  reminders: { name: 'Reminders', description: 'Picking up where you left off, and a free classic each week' },
  community: { name: 'Community', description: 'Hearts for your writing, and the monthly contest' },
  offers: { name: 'Offers and news', description: 'Offers and what’s new in voiceCraftee' },
};

const TOKEN_KEY = 'notifications.token';
const ASKED_KEY = 'notifications.askedAt';

async function setUpChannels(N: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  await Promise.all(
    Object.entries(CHANNELS).map(([id, c]) =>
      N.setNotificationChannelAsync(id, {
        name: c.name,
        description: c.description,
        importance: c.high ? N.AndroidImportance.HIGH : N.AndroidImportance.DEFAULT,
      }),
    ),
  );
}

/** Whether the phone lets the app notify, and whether Android will still ask (false after "Don't allow" twice) */
export async function permission() {
  if (!pushAvailable) return { granted: false, canAsk: false };
  const { granted, canAskAgain } = await (await loadNotifications()).getPermissionsAsync();
  return { granted, canAsk: canAskAgain };
}

/** Sends this phone's push token to the server, when the phone allows notifications */
export async function registerThisPhone() {
  if (!pushAvailable) return;
  const N = await loadNotifications();
  // Android needs the channels before it hands out a token
  await setUpChannels(N);
  if (!(await N.getPermissionsAsync()).granted) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const { data: token } = await N.getExpoPushTokenAsync({ projectId });
  await notificationsApi.saveDevice(token, Platform.OS === 'ios' ? 'ios' : 'android');
  await secureStorage.set(TOKEN_KEY, token);
}

/** Signing out: this phone stops getting the account's notifications */
export async function forgetThisPhone() {
  try {
    const token = await secureStorage.get(TOKEN_KEY);
    if (!token) return;
    await notificationsApi.forgetDevice(token);
    await secureStorage.remove(TOKEN_KEY);
  } catch {
    // Signing out never waits on this; whoever signs in next takes the phone over
  }
}

/** Shows Android's own question; true if they allowed it. Once they've said no for good, opens the app's settings */
export async function askPermission() {
  if (!pushAvailable) return false;
  const N = await loadNotifications();
  await setUpChannels(N);
  const before = await N.getPermissionsAsync();
  if (before.granted) return true;
  if (!before.canAskAgain) {
    await Linking.openSettings();
    return false;
  }
  const { granted } = await N.requestPermissionsAsync();
  if (granted) await registerThisPhone().catch(() => {});
  return granted;
}

/**
 * Asks once, at a moment the point is plain: something long is on its way
 * (an MP3, a book), or they've come back on another day. After that only the
 * Notifications page asks.
 */
export async function askOnce() {
  try {
    if (!pushAvailable || (await secureStorage.get(ASKED_KEY))) return;
    const { granted, canAsk } = await permission();
    if (granted || !canAsk) return;
    await secureStorage.set(ASKED_KEY, String(Date.now()));
    await askPermission();
  } catch {
    // Never worth an error
  }
}

/** Where a notification goes when tapped: a page in the app, or a web page */
export function openNotificationLink(url: string | null | undefined) {
  if (!url) return router.navigate('/notifications');
  if (url.startsWith('https://')) return void Linking.openURL(url).catch(() => {});
  router.navigate(url as Href);
}
