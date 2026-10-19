/**
 * For long lists of rows with covers: fewer rows drawn up front and kept
 * around off screen than React Native's defaults (10 and 21 screens' worth),
 * which keeps scrolling smooth and memory low on slower phones.
 */
export const lightList = {
  initialNumToRender: 10,
  maxToRenderPerBatch: 8,
  windowSize: 9,
} as const;
