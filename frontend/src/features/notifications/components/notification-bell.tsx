import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { useTokens } from '@/lib/use-tokens';

import { useUnreadCount } from '../hooks';

/** The way to the inbox, beside the account on the shelf; a dot while something is new */
export function NotificationBell() {
  const t = useTokens();
  const unread = useUnreadCount();
  return (
    <Pressable
      onPress={() => router.push('/notifications')}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
      hitSlop={6}
      className="size-10 items-center justify-center rounded-full active:bg-default"
    >
      <Bell size={21} color={t.foreground} />
      {unread ? <View className="absolute right-2 top-2 size-2.5 rounded-full bg-accent" style={{ borderWidth: 2, borderColor: t.background }} /> : null}
    </Pressable>
  );
}
