import { router } from 'expo-router';
import { View } from 'react-native';

import { ActionSheet } from '@/components/ui/action-sheet';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useAdsStatus } from '@/features/ads/hooks';
import { AD_UNITS, useAdsSdk } from '@/features/ads/lib/ads-sdk';
import { useVoice } from '@/features/voices/hooks/use-voices';

import { audioEngine } from '../engine/audio-engine';
import { usePlayerStore, type MinutesUp } from '../store/player.store';

const close = () => usePlayerStore.setState({ minutesUp: null });

/**
 * The voice reading ran out of minutes, so playback stopped. Rather than
 * switching voices behind the listener's back, this asks: more minutes to keep
 * the voice, or the phone's own voice for free.
 */
export function MinutesUpSheet() {
  const asked = usePlayerStore((s) => s.minutesUp);
  return (
    <ActionSheet visible={!!asked} onClose={close} title={asked ? `Your ${asked.tier === 'expressive' ? 'Expressive' : 'Natural'} minutes are used up` : undefined}>
      {asked ? <Choices asked={asked} /> : null}
    </ActionSheet>
  );
}

function Choices({ asked }: { asked: MinutesUp }) {
  const name = useVoice(asked.voiceId)?.name ?? 'this voice';
  const ads = useAdsStatus().data;
  const { ready, canRequestAds, rewardReady, showReward } = useAdsSdk();
  // Ads give Natural minutes (Free plan), while today's last
  const ad = asked.tier === 'natural' && ads?.showAds && ready && canRequestAds && !!AD_UNITS.rewarded && ads.reward.leftToday > 0 && rewardReady && showReward ? showReward : null;

  const go = (path: '/plans' | '/natural-voices') => {
    close();
    router.push(path);
  };

  return (
    <View className="gap-3">
      <Text variant="lead">
        {asked.phoneVoice
          ? `Get more minutes to keep listening to ${name}, or carry on free with your phone's own voice. It reads plainly, without feelings.`
          : `Get more minutes to keep listening to ${name}.`}
      </Text>
      <View className="mt-2 gap-3">
        <PrimaryButton label="Get more minutes" onPress={() => go('/plans')} />
        {ad ? (
          <PrimaryButton
            label={`Watch an ad for ${ads!.reward.minutes} more minutes`}
            variant="secondary"
            onPress={() => {
              close();
              ad();
            }}
          />
        ) : null}
        {asked.offerOnDevice ? <PrimaryButton label="Get free Natural voices for this phone" variant="secondary" onPress={() => go('/natural-voices')} /> : null}
        {asked.phoneVoice ? <PrimaryButton label="Use my phone's voice" variant="secondary" onPress={() => audioEngine.usePhoneVoice()} /> : null}
      </View>
      <TextLink onPress={close} className="mt-1 self-center py-2">
        Not now
      </TextLink>
    </View>
  );
}
