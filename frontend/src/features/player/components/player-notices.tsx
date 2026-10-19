import { useToast } from 'heroui-native';
import { useEffect } from 'react';

import { usePlayerStore } from '../store/player.store';

/** Shows the player's one-off messages (e.g. "switched to your phone's voice") as toasts */
export function PlayerNotices() {
  const { toast } = useToast();
  const notice = usePlayerStore((s) => s.notice);

  useEffect(() => {
    if (!notice) return;
    toast.show({ label: notice.message });
    usePlayerStore.setState({ notice: null });
  }, [notice, toast]);

  return null;
}
