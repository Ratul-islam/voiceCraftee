import { Text } from './text';

/** "voiceCraftee" with the periwinkle "Craftee" */
export function Wordmark({ size = 44 }: { size?: number }) {
  return (
    <Text
      variant="display"
      style={{ fontSize: size, lineHeight: size * 1.18 }}
      accessibilityRole="header"
      accessibilityLabel="voiceCraftee"
    >
      voice<Text variant="display" className="text-periwinkle" style={{ fontSize: size, lineHeight: size * 1.18 }}>Craftee</Text>
    </Text>
  );
}
