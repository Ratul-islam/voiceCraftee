import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { BrandLogo } from '@/components/ui/brand-logo';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Text } from '@/components/ui/text';
import { haptics } from '@/lib/haptics';
import { cardShadow } from '@/lib/use-tokens';

import { TOUR_STEPS, TOUR_STOPS } from '../tour-steps';
import { measureTourTarget, useTour, type TourRect } from '../tour.store';

const AnimatedPath = Animated.createAnimatedComponent(Path);

// Room between what's pointed at and the edge of its spotlight, and between the spotlight and the card
const PAD = 8;
const GAP = 14;
const DIM = 'rgba(9, 9, 30, 0.66)';
const GLIDE = { duration: 380, easing: Easing.out(Easing.cubic) };
// Lets a tab or a scroll finish moving before the next stop is measured
const SETTLE_MS = 80;

/** The screen with a rounded hole cut where the spotlight is */
function holePath(w: number, h: number, x: number, y: number, hw: number, hh: number) {
  'worklet';
  const r = Math.min(hw, hh) / 2;
  return (
    `M0 0H${w}V${h}H0Z` +
    `M${x + r} ${y}H${x + hw - r}A${r} ${r} 0 0 1 ${x + hw} ${y + r}V${y + hh - r}A${r} ${r} 0 0 1 ${x + hw - r} ${y + hh}` +
    `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + hh - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  );
}

/**
 * The first-time tour, over the whole app: the screen dims, a spotlight glides
 * to each thing worth knowing, and a card says what it's for. Next, Skip, or
 * the back button to leave.
 */
export function TourOverlay() {
  const step = useTour((s) => s.step);
  return step === null ? null : <Overlay step={step} />;
}

function Overlay({ step }: { step: number }) {
  const still = useReducedMotion();
  const current = TOUR_STEPS[step];
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Where the spotlight is, for the step it was measured for
  const [measured, setMeasured] = useState<{ step: number; rect: TourRect } | null>(null);
  const spot = current.target && measured?.step === step ? measured.rect : null;
  const origin = useRef({ x: 0, y: 0 });
  const root = useRef<View>(null);
  const laidOut = useRef(false);

  // The spotlight; it starts as a point in the middle and grows onto the first stop
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const screenW = useSharedValue(0);
  const screenH = useSharedValue(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      useTour.getState().stop();
      return true;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!size.width) return;
    const moveTo = (r: TourRect) => {
      const go = (v: typeof x, to: number) => v.set(still ? to : withTiming(to, GLIDE));
      go(x, r.x);
      go(y, r.y);
      go(w, r.width);
      go(h, r.height);
    };
    if (!current.target) {
      moveTo({ x: size.width / 2, y: size.height / 2, width: 0, height: 0 });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const r = await measureTourTarget(current.target!);
      if (cancelled) return;
      const local = r && { x: r.x - origin.current.x - PAD, y: r.y - origin.current.y - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
      // Not on screen right now (not drawn, or scrolled away): go on to the next stop
      if (!local || local.y + local.height < 0 || local.y > size.height) {
        useTour.getState().next();
        return;
      }
      setMeasured({ step, rect: local });
      moveTo(local);
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [current, step, size, still, x, y, w, h]);

  const hole = useAnimatedProps(() => ({ d: holePath(screenW.get(), screenH.get(), x.get(), y.get(), w.get(), h.get()) }));

  // A soft ring breathing around the spotlight
  const ring = useSharedValue(1);
  useEffect(() => {
    if (!still) ring.set(withRepeat(withSequence(withTiming(1.08, { duration: 750 }), withTiming(1, { duration: 750 })), -1));
    return () => cancelAnimation(ring);
  }, [ring, still]);
  const ringStyle = useAnimatedStyle(() => ({
    left: x.get(),
    top: y.get(),
    width: w.get(),
    height: h.get(),
    borderRadius: Math.min(w.get(), h.get()) / 2,
    opacity: w.get() > 1 ? 2 - ring.get() * 1.1 : 0,
    transform: [{ scale: ring.get() }],
  }));

  const next = () => {
    haptics.tap();
    useTour.getState().next();
  };
  const finish = (go?: () => void) => {
    haptics.tap();
    useTour.getState().stop();
    go?.();
  };

  // The card goes below a spotlight in the top half of the screen, above one in the bottom half
  const below = spot ? spot.y + spot.height / 2 < size.height / 2 : false;
  const stopNumber = TOUR_STEPS.slice(0, step + 1).filter((s) => s.target).length;
  const enter = still ? undefined : (below ? FadeInDown : FadeInUp).duration(280).delay(120);

  return (
    <Animated.View
      entering={still ? undefined : FadeIn.duration(250)}
      exiting={still ? undefined : FadeOut.duration(200)}
      style={StyleSheet.absoluteFill}
      accessibilityViewIsModal
    >
      <View
        ref={root}
        collapsable={false}
        style={StyleSheet.absoluteFill}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          screenW.set(width);
          screenH.set(height);
          // The spotlight grows from the middle, the first time only
          if (!laidOut.current) {
            laidOut.current = true;
            x.set(width / 2);
            y.set(height / 2);
          }
          root.current?.measureInWindow((ox, oy) => {
            origin.current = { x: ox, y: oy };
            setSize({ width, height });
          });
        }}
      />
      {/* Touches stop here: the tour is driven by its own buttons */}
      <Pressable style={StyleSheet.absoluteFill} accessible={false}>
        <Svg width="100%" height="100%">
          <AnimatedPath animatedProps={hole} fill={DIM} fillRule="evenodd" />
        </Svg>
      </Pressable>
      <Animated.View pointerEvents="none" className="absolute border-2 border-white" style={[{ boxShadow: '0px 0px 18px rgba(255, 255, 255, 0.35)' }, ringStyle]} />

      {size.width ? (
        current.target ? (
          spot ? (
            <Animated.View
              key={current.id}
              entering={enter}
              className="absolute inset-x-5"
              style={below ? { top: spot.y + spot.height + GAP } : { bottom: size.height - spot.y + GAP }}
            >
              <Card title={current.title} body={current.body}>
                <View className="flex-row items-center justify-between">
                  <Text variant="caption">{stopNumber} of {TOUR_STOPS}</Text>
                  <View className="flex-row items-center gap-1">
                    <Pressable onPress={() => finish()} accessibilityRole="button" hitSlop={6} className="rounded-full px-4 py-2.5 active:opacity-70">
                      <Text className="text-[15px] font-medium text-muted">Skip</Text>
                    </Pressable>
                    <PrimaryButton label="Next" size="md" onPress={next} />
                  </View>
                </View>
              </Card>
            </Animated.View>
          ) : null
        ) : (
          <View className="absolute inset-0 justify-center px-5" pointerEvents="box-none">
            <Animated.View key={current.id} entering={still ? undefined : FadeInDown.duration(300).delay(150)}>
              <Card title={current.title} body={current.body} logo={step === 0}>
                {step === 0 ? (
                  <View className="gap-1">
                    <PrimaryButton label="Show me around" onPress={next} />
                    <Pressable onPress={() => finish()} accessibilityRole="button" className="h-12 items-center justify-center rounded-full active:opacity-70">
                      <Text className="text-[15px] font-medium text-muted">Skip the tour</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View className="gap-2.5">
                    <PrimaryButton label="Add your first item" onPress={() => finish(() => router.push('/import'))} />
                    <PrimaryButton label="Explore free classics" variant="secondary" onPress={() => finish(() => router.navigate('/explore'))} />
                  </View>
                )}
              </Card>
            </Animated.View>
          </View>
        )
      ) : null}
    </Animated.View>
  );
}

function Card({ title, body, logo, children }: { title: string; body: string; logo?: boolean; children: ReactNode }) {
  return (
    <View className="gap-4 rounded-[26px] bg-surface p-5 dark:border dark:border-border" style={{ boxShadow: cardShadow }}>
      {logo ? <BrandLogo size={56} flat /> : null}
      <View className="gap-1.5">
        <Text variant="title" accessibilityRole="header" className="text-[19px] leading-[25px]">{title}</Text>
        <Text variant="lead" className="text-[15.5px] leading-[23px]">{body}</Text>
      </View>
      {children}
    </View>
  );
}
