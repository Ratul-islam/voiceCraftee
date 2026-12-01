import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Switch, useToast } from 'heroui-native';
import { Bell, ChevronRight, FileAudio, FileText, Flag, Gift, Languages, Leaf, LifeBuoy, Map as MapIcon, Mic, Podcast, Shield, ShieldCheck, Star } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';

import { GlassCard } from '@/components/ui/glass-card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ChoiceChips, SettingsRow, SettingsSection } from '@/components/ui/settings';
import { Text } from '@/components/ui/text';
import { formatResetDate, formatTimeLeft } from '@/features/account/lib/allowance';
import { RewardAdRow } from '@/features/ads/components/reward-ad-row';
import { showAdPrivacyOptions, useAdsSdk } from '@/features/ads/lib/ads-sdk';
import { SUPPORT_EMAIL } from '@/features/legal/content';
import { useListeningStats } from '@/features/library/hooks/use-documents';
import { offlineFiles, useOfflineStore } from '@/features/offline/offline-files';
import { megabytes } from '@/features/offline/offline-panel';
import { ReportProblemSheet } from '@/features/problem-reports/components/report-problem-sheet';
import { useTour } from '@/features/tour/tour.store';
import { offersOwnVoice, useOwnVoice } from '@/features/own-voice/hooks';
import { isOnDeviceActive, onDeviceVoice, useOnDeviceStore } from '@/features/on-device/on-device-voice';
import { VoiceAvatar } from '@/features/voices/components/voice-avatar';
import { useUpdatePreferences, useUsage, useVoices } from '@/features/voices/hooks/use-voices';
import { getErrorMessage } from '@/lib/api/api-error';
import { LANGUAGE_NAMES, LANGUAGE_NAMES_EN, LANGS, type Lang } from '@/lib/languages';
import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { useTokens } from '@/lib/use-tokens';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const GOALS = [15, 30, 45, 60];
const THEMES: ThemePreference[] = ['system', 'light', 'dark'];
const THEME_LABELS: Record<ThemePreference, string> = { system: 'Match phone', light: 'Light', dark: 'Dark' };
const PACKAGE = Constants.expoConfig?.android?.package ?? 'com.voicecraftee.app';
// Language tiles shown before "All languages"
const FIRST_LANGUAGES = 5;

/** Opens the app's Play Store listing (the Play app if installed, otherwise the web page) */
async function openStoreListing() {
  try {
    await Linking.openURL(`market://details?id=${PACKAGE}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE}`);
  }
}

// The way back to the shelf has to finish before the tour measures what's on it
const REPLAY_DELAY_MS = 450;

/** Back to the shelf, where the tour's stops are, and start it again */
function replayTour() {
  router.dismissTo('/');
  setTimeout(() => useTour.getState().start(), REPLAY_DELAY_MS);
}

/**
 * Plan, listening, voices, playback, appearance and app info: the settings that
 * used to fill Studio, now on the Profile screen.
 */
export function SettingsSections() {
  const t = useTokens();
  const { toast } = useToast();
  const { data } = useVoices();
  const usage = useUsage();
  const stats = useListeningStats();
  const update = useUpdatePreferences();
  const [theme, setTheme] = useThemePreference();
  const adPrivacy = useAdsSdk((s) => s.privacyOptionsRequired);
  const onDevice = useOnDeviceStore();
  const ownVoice = useOwnVoice().data;
  const onDeviceActive = isOnDeviceActive(onDevice);
  const prefs = data?.preferences;
  const [reporting, setReporting] = useState(false);

  const save = (body: Parameters<typeof update.mutate>[0]) =>
    update.mutate(body, { onError: (e) => toast.show({ variant: 'danger', label: getErrorMessage(e) }) });

  /** An email to support, with the app and Android versions filled in; a phone may have no email app */
  const askForHelp = () => {
    const about = `voiceCraftee ${Constants.expoConfig?.version ?? ''}, Android ${Platform.Version}`;
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('voiceCraftee help')}&body=${encodeURIComponent(`\n\n${about}`)}`;
    Linking.openURL(url).catch(() => toast.show({ label: 'No email app found', description: `Write to us at ${SUPPORT_EMAIL}` }));
  };

  // One tile per language: who reads it; opens the Voices page on that language
  const voiceTile = (lang: Lang) => {
    const voice = data?.voices.find((v) => v.id === prefs?.voices[lang]);
    return (
      <Pressable
        key={lang}
        onPress={() => router.push({ pathname: '/voices', params: { lang } })}
        accessibilityRole="button"
        accessibilityLabel={`${LANGUAGE_NAMES_EN[lang]}: ${voice?.name ?? 'loading'}. Change voice`}
        className="flex-1 gap-3 rounded-3xl bg-surface p-3.5 active:opacity-80"
        style={{ boxShadow: '0px 2px 12px rgba(80, 99, 184, 0.08)' }}
      >
        <View className="flex-row items-center justify-between">
          <VoiceAvatar name={voice?.name ?? '?'} id={voice?.id} size={40} phone={voice?.tier === 'phone'} />
          <ChevronRight size={16} color={t.muted} />
        </View>
        <View>
          <Text className="text-[16px] font-bold" numberOfLines={1}>{voice?.name ?? '…'}</Text>
          <Text variant="caption" numberOfLines={1}>
            {LANGUAGE_NAMES[lang]}
            {lang !== 'en' ? ` · ${LANGUAGE_NAMES_EN[lang]}` : ''}
          </Text>
        </View>
      </Pressable>
    );
  };
  const tiles = [...LANGS.slice(0, FIRST_LANGUAGES).map(voiceTile), <AllLanguagesTile key="all" count={LANGS.length} />];

  const downloads = Object.values(useOfflineStore((s) => s.downloads));
  const downloadsSize = downloads.reduce((n, d) => n + d.sizeBytes, 0);
  const removeDownloads = () =>
    Alert.alert('Remove all downloads?', 'They’ll stream again next time you play them.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => offlineFiles.removeAll() },
    ]);
  const natural = usage.data?.natural;
  const expressive = usage.data?.expressive;
  const todayMin = Math.floor((stats.data?.todaySec ?? 0) / 60);
  const streak = stats.data?.streakDays ?? 0;

  return (
    <>
      <SettingsSection title="Your listening">
        <View className="gap-3 p-3">
          <View className="flex-row items-baseline justify-between">
            <Text className="text-[16px] font-semibold">{todayMin} of {prefs?.dailyGoalMinutes ?? 30} minutes today</Text>
            {streak > 1 ? <Text variant="caption">{streak} days in a row</Text> : null}
          </View>
          <ProgressBar value={stats.data?.goalFraction ?? 0} />
        </View>
      </SettingsSection>

      <SettingsSection title="Plan">
        <View className="gap-3 p-3">
          <View className="flex-row items-baseline justify-between">
            <Text className="text-[16px] font-semibold">{usage.data?.plan.name ?? 'Free'} plan</Text>
            {usage.data?.plan.expiresAt ? (
              <Text variant="caption">
                {usage.data.plan.renews ? 'Renews' : 'Ends'} {formatResetDate(usage.data.plan.expiresAt.slice(0, 10))}
              </Text>
            ) : null}
          </View>
          <View className="gap-1.5">
            <View className="flex-row items-baseline justify-between">
              <Text className="text-[15px]">Natural voices</Text>
              <Text variant="caption">{natural ? `${formatTimeLeft(natural.remainingSec)} left` : '…'}</Text>
            </View>
            <ProgressBar value={natural ? natural.usedSec / Math.max(natural.limitSec, 1) : 0} />
            {onDeviceActive ? <Text variant="caption">Natural voices made on this phone don’t use these minutes.</Text> : null}
          </View>
          <View className="gap-1.5">
            <View className="flex-row items-baseline justify-between">
              <Text className="text-[15px]">{expressive?.trial ? 'Expressive voices (free trial)' : 'Expressive voices'}</Text>
              <Text variant="caption">{expressive ? `${formatTimeLeft(expressive.remainingSec)} left` : '…'}</Text>
            </View>
            <ProgressBar value={expressive ? expressive.usedSec / Math.max(expressive.limitSec, 1) : 0} />
            {expressive?.bonusSec ? <Text variant="caption">Includes {formatTimeLeft(expressive.bonusSec)} from Studio packs and invites</Text> : null}
          </View>
          <Text variant="caption">
            {usage.data ? `Monthly minutes reset on ${formatResetDate(usage.data.resetsOn)}. ` : ''}Audio you&apos;ve already heard replays for free.
          </Text>
        </View>
        {onDeviceVoice.isSupported ? (
          <SettingsRow
            icon={<Leaf size={19} color={t.foreground} />}
            label="Natural voices on this phone"
            detail={
              onDevice.progress
                ? 'Downloading…'
                : onDeviceActive
                  ? 'On: free and unlimited'
                  : onDevice.status.installed
                    ? 'Downloaded, not in use'
                    : 'Download once, then they’re free'
            }
            onPress={() => router.push('/natural-voices')}
          />
        ) : null}
        <RewardAdRow />
        <SettingsRow label="See plans" onPress={() => router.push('/plans')} />
      </SettingsSection>

      <SettingsSection title="Share and listen anywhere">
        <SettingsRow
          icon={<Gift size={19} color={t.foreground} />}
          label="Invite friends"
          detail="You both get 10 Expressive minutes"
          onPress={() => router.push('/invite')}
        />
        <SettingsRow
          icon={<Podcast size={19} color={t.foreground} />}
          label="Private podcast"
          detail="Plus · Your documents in any podcast app"
          onPress={() => router.push('/podcast')}
        />
        <SettingsRow
          icon={<FileAudio size={19} color={t.foreground} />}
          label="Your exports"
          detail="Every MP3 you’ve made, to play or save again"
          onPress={() => router.push('/exports')}
        />
      </SettingsSection>

      <View className="gap-2.5">
        <View className="flex-row items-baseline justify-between px-1">
          <Text variant="label" className="text-muted">Voices</Text>
          <Text variant="caption">Who reads each language</Text>
        </View>
        {Array.from({ length: Math.ceil(tiles.length / 2) }, (_, row) => (
          <View key={row} className="flex-row gap-2.5">
            {tiles.slice(row * 2, row * 2 + 2)}
          </View>
        ))}
        {offersOwnVoice(ownVoice) ? (
          <GlassCard className="p-1.5">
            <SettingsRow
              icon={<Mic size={19} color={t.foreground} />}
              label="Your voice"
              detail={
                ownVoice.status === 'ready'
                  ? 'Recorded. Choose it in any language'
                  : ownVoice.status === 'locked'
                    ? `Saved. It reads again on ${ownVoice.plan}`
                    : `${ownVoice.plan} · Hear your documents in your own voice`
              }
              onPress={() => router.push('/own-voice')}
            />
          </GlassCard>
        ) : null}
      </View>

      {downloads.length ? (
        <SettingsSection title="Downloads">
          <SettingsRow
            label="Saved for offline"
            value={`${downloads.length === 1 ? '1 item' : `${downloads.length} items`}, ${megabytes(downloadsSize)}`}
          />
          <SettingsRow label="Remove all downloads" destructive onPress={removeDownloads} />
        </SettingsSection>
      ) : null}

      <SettingsSection title="Playback">
        <Text className="px-3 pt-3 text-[16px] font-medium">Speed</Text>
        <ChoiceChips options={SPEEDS} value={prefs?.speed} format={(v) => `${v}×`} onChange={(speed) => save({ speed })} />
        <Text className="px-3 pt-1 text-[16px] font-medium">Daily goal</Text>
        <ChoiceChips options={GOALS} value={prefs?.dailyGoalMinutes} format={(v) => `${v} min`} onChange={(dailyGoalMinutes) => save({ dailyGoalMinutes })} />
        <SettingsRow
          label="Play next automatically"
          detail="When something finishes, the next unfinished item in the same place starts."
          right={
            <Switch
              isSelected={prefs?.autoPlayNext ?? true}
              onSelectedChange={(autoPlayNext) => save({ autoPlayNext })}
              accessibilityLabel="Play next automatically"
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="Notifications">
        <SettingsRow
          icon={<Bell size={19} color={t.foreground} />}
          label="What to tell me"
          detail="Ready, reminders, Community, offers"
          onPress={() => router.push('/notification-settings')}
        />
      </SettingsSection>

      <SettingsSection title="Appearance">
        <ChoiceChips options={THEMES} value={theme} format={(v) => THEME_LABELS[v]} onChange={setTheme} />
      </SettingsSection>

      <SettingsSection title="About">
        <SettingsRow icon={<MapIcon size={19} color={t.foreground} />} label="Take the tour again" onPress={replayTour} />
        <SettingsRow icon={<LifeBuoy size={19} color={t.foreground} />} label="Help and feedback" detail="Write to us" onPress={askForHelp} />
        <SettingsRow icon={<Flag size={19} color={t.foreground} />} label="Report a problem" detail="Offensive or wrong AI results" onPress={() => setReporting(true)} />
        <SettingsRow icon={<Star size={19} color={t.foreground} />} label="Rate voiceCraftee on Google Play" onPress={() => void openStoreListing()} />
        <SettingsRow icon={<FileText size={19} color={t.foreground} />} label="Terms of service" onPress={() => router.push('/legal/terms')} />
        <SettingsRow icon={<Shield size={19} color={t.foreground} />} label="Privacy policy" onPress={() => router.push('/legal/privacy')} />
        {adPrivacy ? (
          <SettingsRow
            icon={<ShieldCheck size={19} color={t.foreground} />}
            label="Ad privacy choices"
            onPress={() => void showAdPrivacyOptions().catch((e) => toast.show({ variant: 'danger', label: getErrorMessage(e) }))}
          />
        ) : null}
      </SettingsSection>

      <ReportProblemSheet target={reporting ? {} : null} onClose={() => setReporting(false)} />
    </>
  );
}

/** The last tile: every language on the Voices page */
function AllLanguagesTile({ count }: { count: number }) {
  const t = useTokens();
  return (
    <Pressable
      onPress={() => router.push('/voices')}
      accessibilityRole="button"
      className="flex-1 justify-between gap-3 rounded-3xl border border-dashed border-border p-3.5 active:opacity-70"
    >
      <View className="size-10 items-center justify-center rounded-full bg-accent-soft-bg">
        <Languages size={19} color={t.accent} />
      </View>
      <View>
        <Text className="text-[16px] font-bold text-accent">All languages</Text>
        <Text variant="caption">{count} languages, every voice</Text>
      </View>
    </Pressable>
  );
}
