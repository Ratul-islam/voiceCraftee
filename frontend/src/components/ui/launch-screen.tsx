import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Rect } from 'react-native-svg';

import { BRAND_FROM, LogoTile, MarkSwooshes } from './brand-logo';
import { MARK_BARS } from './brand-mark.data';
import { Text } from './text';
import { Wordmark } from './wordmark';

// Same size and place as the splash image (app.json, imageWidth), so the hand-over can't be seen
const LOGO = 76;
// How far the logo grows once the splash has gone
const GROWN = 1.3;
// The bars "say" something, then the name comes in
const WAVE_AT = 180;
const BAR_STEP = 70;
const NAME_AT = 520;
// The intro always plays this long, even when the app is ready sooner
const INTRO_MS = 1500;
const EXIT_MS = 380;
// Only a slow start says anything
const SAY_AFTER_MS = 2600;

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const ease = Easing.bezier(0.33, 0, 0.2, 1);

/** One voice bar: k scales its height about its own middle, like a level meter */
function Bar({ index, looping, still }: { index: number; looping: boolean; still: boolean }) {
  const b = MARK_BARS[index];
  const k = useSharedValue(1);

  useEffect(() => {
    if (still) return;
    // Dip, jump, settle: one spoken syllable passing left to right
    const syllable = (rest: number) =>
      withSequence(
        withTiming(0.35, { duration: 200, easing: ease }),
        withTiming(1.3, { duration: 230, easing: ease }),
        withSpring(1, { damping: 9, stiffness: 180 }),
        withTiming(1, { duration: rest }),
      );
    if (looping) {
      k.set(withRepeat(withDelay(index * BAR_STEP, syllable(500 - index * BAR_STEP)), -1));
    } else {
      k.set(withDelay(WAVE_AT + index * BAR_STEP, syllable(0)));
    }
  }, [index, looping, still, k]);

  const props = useAnimatedProps(() => {
    const h = b.h * k.get();
    return { y: b.y + (b.h - h) / 2, height: h };
  });

  return <AnimatedRect x={b.x} width={b.w} rx={b.w / 2} fill="#fff" animatedProps={props} />;
}

/** A soft outline of the tile spreading out behind it, like sound */
function Ring({ delay, still }: { delay: number; still: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!still) t.set(withDelay(delay, withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) })));
  }, [delay, still, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.get() === 0 ? 0 : 0.45 * (1 - t.get()),
    transform: [{ scale: 1 + t.get() * 1.4 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.ring, style]} />;
}

interface LaunchScreenProps {
  /** The saved session is restored and the app can be shown */
  ready: boolean;
  /** Called once the intro has faded out */
  onDone: () => void;
  /** The native splash can go: this screen now looks the same */
  onShown?: () => void;
}

/**
 * The opening: takes over from the native splash in the same place, the voice bars
 * speak, sound rings spread and the name rises in, then it fades into the app.
 * On a slow start the bars keep talking and a line explains the wait.
 */
export function LaunchScreen({ ready, onDone, onShown }: LaunchScreenProps) {
  const still = useReducedMotion();
  const [played, setPlayed] = useState(false);
  const [slow, setSlow] = useState(false);

  const grow = useSharedValue(0);
  const name = useSharedValue(0);
  const exit = useSharedValue(0);

  useEffect(() => {
    if (still) {
      grow.set(1);
      name.set(withTiming(1, { duration: 250 }));
    } else {
      grow.set(withDelay(80, withSpring(1, { damping: 14, stiffness: 120 })));
      name.set(withDelay(NAME_AT, withTiming(1, { duration: 450, easing: ease })));
    }
    const done = setTimeout(() => setPlayed(true), still ? 600 : INTRO_MS);
    const wait = setTimeout(() => setSlow(true), SAY_AFTER_MS);
    return () => {
      clearTimeout(done);
      clearTimeout(wait);
    };
  }, [still, grow, name]);

  useEffect(() => {
    if (!played || !ready) return;
    exit.set(
      withTiming(1, { duration: still ? 200 : EXIT_MS, easing: ease }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
    );
  }, [played, ready, still, exit, onDone]);

  const screen = useAnimatedStyle(() => ({ opacity: 1 - exit.get() }));
  const content = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + exit.get() * 0.08 }],
  }));
  const logo = useAnimatedStyle(() => ({
    transform: [{ translateY: -34 * grow.get() }, { scale: 1 + (GROWN - 1) * grow.get() }],
  }));
  const title = useAnimatedStyle(() => ({
    opacity: name.get(),
    transform: [{ translateY: 74 + 14 * (1 - name.get()) }],
  }));

  const looping = played && !ready;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, screen]}
      className="bg-background"
      onLayout={onShown}
      pointerEvents={ready && played ? 'none' : 'auto'}
    >
      <Animated.View style={[styles.centre, content]}>
        <Animated.View style={[styles.stack, logo]}>
          <Ring delay={WAVE_AT + 120} still={still} />
          <Ring delay={WAVE_AT + 420} still={still} />
          <View accessibilityRole="image" accessibilityLabel="voiceCraftee">
            <LogoTile size={LOGO}>
              {MARK_BARS.map((_, i) => (
                <Bar key={i} index={i} looping={looping} still={still} />
              ))}
              <MarkSwooshes />
            </LogoTile>
          </View>
        </Animated.View>
        <Animated.View style={[styles.title, title]}>
          <Wordmark size={30} />
          <Text variant="caption" className="mt-1 tracking-[2px]">
            AI VOICEOVER
          </Text>
        </Animated.View>
      </Animated.View>
      {slow && !ready ? (
        <Animated.View entering={FadeIn.duration(300)} className="absolute bottom-24 inset-x-0 items-center">
          <Text variant="caption">Connecting…</Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  centre: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stack: {
    width: LOGO,
    height: LOGO,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: LOGO,
    height: LOGO,
    borderRadius: LOGO * 0.26,
    borderWidth: 1.5,
    borderColor: BRAND_FROM,
  },
  title: { position: 'absolute', alignItems: 'center' },
});
