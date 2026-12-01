import { useQueryClient } from '@tanstack/react-query';
import { useToast } from 'heroui-native';
import { useEffect, useRef } from 'react';
import { useRewardedAd } from 'react-native-google-mobile-ads';

import { useAuthStore } from '@/features/auth/store/auth.store';
import { getErrorMessage } from '@/lib/api/api-error';
import { reportError } from '@/lib/crash-reports';
import { haptics } from '@/lib/haptics';

import { adsKey, useAdsStatus, useClaimReward } from '../hooks';
import { AD_UNITS, useAdsSdk } from '../lib/ads-sdk';

// AdMob's server callback usually arrives within a few seconds of the reward
const SERVER_REWARD_DELAY_MS = 4000;
// AdMob often has no ad to give (a new account, a quiet hour); asking again too often hurts the account
const RETRY_DELAYS_MS = [30_000, 60_000, 2 * 60_000, 5 * 60_000];

let reportedFailure = false;

/** Keeps one rewarded ad loaded and grants its minutes; only loaded in builds that have the ads SDK */
export default function RewardedAdLoader() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const status = useAdsStatus().data;
  const { ready, canRequestAds } = useAdsSdk();
  const claim = useClaimReward();
  const enabled = !!status?.showAds && status.reward.leftToday > 0 && ready && canRequestAds && !!AD_UNITS.rewarded;

  const ad = useRewardedAd({
    adUnitId: AD_UNITS.rewarded,
    autoLoad: enabled,
    // Lets AdMob tell the server who earned the reward (server-side verification)
    requestOptions: { serverSideVerificationOptions: userId ? { userId } : undefined },
  });

  const loaded = enabled && ad.status === 'loaded';
  const missing = enabled && (ad.status === 'no-fill' || ad.status === 'error');
  const show = ad.show;
  const retry = ad.retry;
  const tries = useRef(0);
  useEffect(() => {
    const retryNow = () => {
      tries.current = 0;
      retry();
    };
    useAdsSdk.setState({ rewardReady: loaded, rewardMissing: missing, showReward: loaded ? () => show() : null, retryReward: missing ? retryNow : null });
  }, [loaded, missing, show, retry]);

  // The library never asks again after a failed load, so ask again after a pause that grows each time
  useEffect(() => {
    if (ad.status === 'loaded') tries.current = 0;
    if (!missing) return;
    if (ad.status === 'error' && !reportedFailure) {
      // A real failure (not just no ad to give) is worth seeing in crash reports, once per launch
      reportedFailure = true;
      reportError(ad.error);
    }
    const delay = RETRY_DELAYS_MS[Math.min(tries.current, RETRY_DELAYS_MS.length - 1)];
    tries.current += 1;
    const timer = setTimeout(retry, delay);
    return () => clearTimeout(timer);
  }, [missing, ad.status, ad.error, retry]);

  const granted = useRef(false);
  useEffect(() => {
    if (!ad.earnedReward || granted.current || !status) return;
    granted.current = true;
    const minutes = status.reward.minutes;
    void (async () => {
      try {
        if (status.reward.verifiedByServer) {
          await new Promise((r) => setTimeout(r, SERVER_REWARD_DELAY_MS));
          await Promise.all([queryClient.invalidateQueries({ queryKey: ['usage'] }), queryClient.invalidateQueries({ queryKey: adsKey })]);
        } else {
          await claim.mutateAsync();
        }
        haptics.success();
        toast.show({ variant: 'success', label: `${minutes} more Natural minutes added. Pick a Natural voice to use them.` });
      } catch (e) {
        toast.show({ variant: 'danger', label: getErrorMessage(e) });
      }
    })();
  }, [ad.earnedReward, status, claim, queryClient, toast]);

  // Ready the next one after this one closes
  const load = ad.load;
  useEffect(() => {
    if (ad.status !== 'closed') return;
    granted.current = false;
    if (enabled) load();
  }, [ad.status, enabled, load]);

  return null;
}
