import { router } from 'expo-router';
import { Bell, CircleCheck, Gift, Heart, Settings2, Sparkles } from 'lucide-react-native';
import { useEffect } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudBackground } from '@/components/ui/cloud-background';
import { IconButton } from '@/components/ui/icon-button';
import { IconTile } from '@/components/ui/icon-tile';
import { LoadingState } from '@/components/ui/load-error';
import { ScreenHeader } from '@/components/ui/settings';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useTokens } from '@/lib/use-tokens';

import type { InboxItem, NotificationKind } from '../api/notifications.api';
import { PermissionCard } from '../components/permission-card';
import { useInbox, useMarkAllRead, useOpenNotification } from '../hooks';

const KIND_ICON: Record<NotificationKind, typeof Bell> = {
  updates: CircleCheck,
  offers: Gift,
  reminders: Sparkles,
  community: Heart,
};

/** "Just now", "12 min ago", "3 h ago", "2 Oct" */
function when(iso: string) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 2) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/**
 * Everything voiceCraftee has told the listener: what's ready, minutes and plan
 * news, reminders, Community and offers. New ones keep their dot for this
 * visit; opening the page counts them all as read.
 */
export default function InboxScreen() {
  const insets = useSafeAreaInsets();
  const t = useTokens();
  const inbox = useInbox();
  const markAllRead = useMarkAllRead();
  const open = useOpenNotification();
  const items = inbox.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = inbox.data?.pages[0]?.unreadCount ?? 0;

  useEffect(() => {
    if (unread > 0 && !markAllRead.isPending) markAllRead.mutate();
    // When new ones are seen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  const header = (
    <View className="gap-4 pb-3">
      <ScreenHeader
        title="Notifications"
        onBack={router.back}
        right={
          <IconButton accessibilityLabel="Notification settings" onPress={() => router.push('/notification-settings')}>
            <Settings2 size={21} color={t.foreground} />
          </IconButton>
        }
      />
      <PermissionCard />
    </View>
  );

  return (
    <CloudBackground>
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 40, paddingHorizontal: 20, gap: 6 }}
        ListHeaderComponent={header}
        renderItem={({ item }) => <Row item={item} onPress={() => open(item.id, item.url)} />}
        onEndReached={() => inbox.hasNextPage && !inbox.isFetchingNextPage && void inbox.fetchNextPage()}
        ListEmptyComponent={
          inbox.data ? (
            <View className="items-center gap-3 px-6 pt-16">
              <IconTile size={56} round>
                <Bell size={24} color={t.accent} />
              </IconTile>
              <Text variant="title">Nothing yet</Text>
              <Text variant="caption" className="text-center">
                When an MP3 or a long import is ready, your minutes run low, or there’s news, it shows up here.
              </Text>
            </View>
          ) : (
            <LoadingState query={inbox} placeholder={<SkeletonRows count={6} cover={40} />} />
          )
        }
      />
    </CloudBackground>
  );
}

function Row({ item, onPress }: { item: InboxItem; onPress: () => void }) {
  const t = useTokens();
  const Icon = KIND_ICON[item.kind] ?? Bell;
  const unread = !item.readAt;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'New. ' : ''}${item.title}. ${item.body}. ${when(item.createdAt)}`}
      className={`flex-row gap-3 rounded-3xl p-3.5 active:opacity-80 ${unread ? 'bg-surface' : ''}`}
    >
      <IconTile size={40} round>
        <Icon size={19} color={t.accent} />
      </IconTile>
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-baseline gap-2">
          <Text className={`flex-1 text-[15px] leading-[21px] ${unread ? 'font-bold' : 'font-semibold'}`} numberOfLines={2}>
            {item.title}
          </Text>
          <Text variant="caption">{when(item.createdAt)}</Text>
        </View>
        <Text variant="caption" numberOfLines={3}>{item.body}</Text>
      </View>
      {unread ? <View className="mt-2 size-2 rounded-full bg-accent" accessibilityElementsHidden /> : null}
    </Pressable>
  );
}
