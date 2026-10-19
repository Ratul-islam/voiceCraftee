import { useFocusEffect } from 'expo-router';
import { BellOff } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { GlassCard } from '@/components/ui/glass-card';
import { IconTile } from '@/components/ui/icon-tile';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Text } from '@/components/ui/text';
import { useTokens } from '@/lib/use-tokens';

import { askPermission, permission, pushAvailable } from '../lib/push';

/**
 * Shown while the phone doesn't let voiceCraftee notify: what's missed, and the
 * way to turn it on (Android's question, or its settings once it won't ask again).
 * Checked again on coming back, in case it was changed in the phone's settings.
 */
export function PermissionCard() {
  const t = useTokens();
  const [state, setState] = useState<{ granted: boolean; canAsk: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      void permission().then(setState).catch(() => {});
    }, []),
  );

  if (!pushAvailable || !state || state.granted) return null;
  return (
    <GlassCard className="gap-3 p-4">
      <View className="flex-row items-center gap-3">
        <IconTile size={40} round>
          <BellOff size={19} color={t.accent} />
        </IconTile>
        <View className="flex-1 gap-0.5">
          <Text className="text-[16px] font-semibold">Notifications are off</Text>
          <Text variant="caption">Turn them on to hear when an MP3 or a long import is ready, and when your minutes run low.</Text>
        </View>
      </View>
      <PrimaryButton
        label={state.canAsk ? 'Turn on notifications' : 'Open phone settings'}
        size="md"
        onPress={() => void askPermission().then(() => permission().then(setState))}
      />
    </GlassCard>
  );
}
