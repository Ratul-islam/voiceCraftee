import { useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { registerTourTarget, type TourTargetId } from '../tour.store';

interface TourTargetProps {
  /** Without an id it's a plain wrapper, so a list of items can wrap them all alike */
  id?: TourTargetId;
  children: ReactNode;
  className?: string;
}

/** Marks something the first-time tour can point at */
export function TourTarget({ id, children, className }: TourTargetProps) {
  const ref = useRef<View>(null);

  useEffect(() => {
    if (!id) return;
    return registerTourTarget(
      id,
      () =>
        new Promise((resolve) => {
          const node = ref.current;
          if (!node) return resolve(null);
          node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
        }),
    );
  }, [id]);

  return (
    <View ref={ref} collapsable={false} className={className}>
      {children}
    </View>
  );
}
