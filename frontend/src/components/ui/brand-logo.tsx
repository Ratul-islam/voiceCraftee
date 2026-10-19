import { useEffect, useId, type ReactNode } from 'react';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { MARK_BARS, MARK_SWOOSHES, MARK_VIEWBOX } from './brand-mark.data';

// The logo's violet, the light theme's hero gradient; the app icon and splash use the same
// (scripts/make-logos.py), so it stays the same in dark mode
export const BRAND_FROM = '#7C69EE';
export const BRAND_TO = '#5741D8';

// The tile around the mark, in drawing units: the mark is 60% of it, as on the icon
const [MX, MY, MSIDE] = MARK_VIEWBOX;
const TILE = MSIDE / 0.6;
const TILE_X = MX + MSIDE / 2 - TILE / 2;
const TILE_Y = MY + MSIDE / 2 - TILE / 2;
const TILE_VIEWBOX = `${TILE_X} ${TILE_Y} ${TILE} ${TILE}`;

/** The violet rounded tile, with whatever mark is drawn inside it (in the logo's 500-unit drawing) */
export function LogoTile({ size, children }: { size: number; children: ReactNode }) {
  const id = `brand-${useId().replace(/:/g, '')}`;
  return (
    <Svg width={size} height={size} viewBox={TILE_VIEWBOX}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={BRAND_FROM} />
          <Stop offset="1" stopColor={BRAND_TO} />
        </LinearGradient>
      </Defs>
      <Rect x={TILE_X} y={TILE_Y} width={TILE} height={TILE} rx={TILE * 0.26} fill={`url(#${id})`} />
      {children}
    </Svg>
  );
}

/** The two swooshes of "VC", in white */
export function MarkSwooshes() {
  return MARK_SWOOSHES.map((d, i) => <Path key={i} d={d} fill="#fff" />);
}

interface BrandLogoProps {
  size?: number;
  /** Breathe gently, e.g. while a sample is "speaking" */
  active?: boolean;
  /** Drop the shadow, for small sizes in headers */
  flat?: boolean;
}

/** voiceCraftee logo: the white "VC" mark on its violet tile, drawn the same as the app icon and splash */
export function BrandLogo({ size = 96, active = false, flat = false }: BrandLogoProps) {
  const still = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (active && !still) {
      scale.set(withRepeat(withSequence(withTiming(1.045, { duration: 700 }), withTiming(1, { duration: 700 })), -1));
    } else {
      cancelAnimation(scale);
      scale.set(withTiming(1, { duration: 200 }));
    }
  }, [active, still, scale]);
  const breathe = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Animated.View
      accessibilityRole="image"
      accessibilityLabel="voiceCraftee"
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * 0.26,
          boxShadow: flat ? undefined : `0px ${size * 0.12}px ${size * 0.3}px rgba(87, 65, 216, 0.3)`,
        },
        breathe,
      ]}
    >
      <LogoTile size={size}>
        {MARK_BARS.map((b, i) => (
          <Rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={b.w / 2} fill="#fff" />
        ))}
        <MarkSwooshes />
      </LogoTile>
    </Animated.View>
  );
}
