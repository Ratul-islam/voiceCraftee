import { createContext, use, useEffect, type ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

// One clock for a whole group, so a page of placeholders pulses together on one animation
const Pulse = createContext<SharedValue<number> | null>(null);

/** Placeholders that pulse in step while the content they stand for loads */
export function SkeletonGroup({ children, className }: { children: ReactNode; className?: string }) {
  const still = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!still) pulse.set(withRepeat(withTiming(0.5, { duration: 750 }), -1, true));
    return () => cancelAnimation(pulse);
  }, [pulse, still]);

  return (
    <Pulse value={pulse}>
      <View
        className={className}
        accessible
        accessibilityLabel="Loading"
        accessibilityRole="progressbar"
        accessibilityState={{ busy: true }}
      >
        {children}
      </View>
    </Pulse>
  );
}

interface SkeletonProps {
  width?: DimensionValue;
  height: number;
  radius?: number;
  className?: string;
}

/** One grey shape inside a SkeletonGroup */
export function Skeleton({ width = '100%', height, radius = 8, className }: SkeletonProps) {
  const pulse = use(Pulse);
  const style = useAnimatedStyle(() => ({ opacity: pulse ? pulse.get() : 1 }));
  return <Animated.View className={`bg-accent/15 dark:bg-surface-tertiary ${className ?? ''}`} style={[{ width, height, borderRadius: radius }, style]} />;
}

/** Rows like the shelf's: a cover and two lines */
export function SkeletonRows({ count = 5, cover = 46, className }: { count?: number; cover?: number; className?: string }) {
  return (
    <SkeletonGroup className={`gap-1 ${className ?? ''}`}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="flex-row items-center gap-3.5 px-2 py-2.5">
          {cover ? <Skeleton width={cover} height={cover} radius={12} /> : null}
          <View className="flex-1 gap-2">
            <Skeleton width={i % 2 ? '58%' : '74%'} height={13} />
            <Skeleton width="36%" height={10} />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

/** A page of cards and lines, for screens that are mostly one form or panel */
export function SkeletonPanel({ className }: { className?: string }) {
  return (
    <SkeletonGroup className={`gap-4 ${className ?? ''}`}>
      <Skeleton height={132} radius={22} />
      <Skeleton width="62%" height={14} />
      <Skeleton width="84%" height={12} />
      <Skeleton height={64} radius={18} />
      <Skeleton height={64} radius={18} />
    </SkeletonGroup>
  );
}

/** Shelves of covers, like Explore's: a section title over a row of covers, twice */
export function SkeletonCovers({ className }: { className?: string }) {
  return (
    <SkeletonGroup className={`gap-7 ${className ?? ''}`}>
      {[0, 1].map((shelf) => (
        <View key={shelf} className="gap-3">
          <Skeleton width={shelf ? '38%' : '46%'} height={16} />
          <View className="flex-row gap-3 overflow-hidden">
            {[0, 1, 2].map((i) => (
              <View key={i} className="gap-2">
                <Skeleton width={112} height={150} radius={16} />
                <Skeleton width={84} height={11} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}
