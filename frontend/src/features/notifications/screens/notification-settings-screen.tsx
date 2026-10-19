import { router } from 'expo-router';
import { Switch, useToast } from 'heroui-native';
import { Linking, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudBackground } from '@/components/ui/cloud-background';
import { ScreenHeader, SettingsRow, SettingsSection } from '@/components/ui/settings';
import { getErrorMessage } from '@/lib/api/api-error';

import type { NotificationKind } from '../api/notifications.api';
import { PermissionCard } from '../components/permission-card';
import { useNotificationSettings, useSaveNotificationSettings } from '../hooks';

const KINDS: { kind: NotificationKind; label: string; detail: string }[] = [
  { kind: 'updates', label: 'Ready and account', detail: 'An MP3 or a long import is ready, minutes running low, and your plan.' },
  { kind: 'reminders', label: 'Reminders', detail: 'Picking up where you left off, and a free classic each week. A few at most.' },
  { kind: 'community', label: 'Community', detail: 'Hearts for your writing, and the monthly contest.' },
  { kind: 'offers', label: 'Offers and news', detail: 'Discounts, and what’s new in voiceCraftee.' },
];

/** Which kinds of notification reach this listener; off means they aren't sent at all */
export default function NotificationSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const { data } = useNotificationSettings();
  const save = useSaveNotificationSettings();

  return (
    <CloudBackground>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 40, paddingHorizontal: 20, gap: 20 }}>
        <ScreenHeader title="Notifications" onBack={router.back} />
        <PermissionCard />
        <SettingsSection title="Tell me about" footer="Each kind can also be silenced in your phone’s settings.">
          {KINDS.map(({ kind, label, detail }) => (
            <SettingsRow
              key={kind}
              label={label}
              detail={detail}
              right={
                <Switch
                  isSelected={data?.[kind] ?? true}
                  isDisabled={!data}
                  onSelectedChange={(on) => save.mutate({ [kind]: on }, { onError: (e) => toast.show({ variant: 'danger', label: getErrorMessage(e) }) })}
                  accessibilityLabel={label}
                />
              }
            />
          ))}
          <SettingsRow label="Phone settings for voiceCraftee" onPress={() => void Linking.openSettings()} />
        </SettingsSection>
      </ScrollView>
    </CloudBackground>
  );
}
