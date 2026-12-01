import { useToast } from 'heroui-native';
import { Flag } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { ActionSheet, SheetAction } from '@/components/ui/action-sheet';
import { InlineAlert } from '@/components/ui/inline-alert';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Text } from '@/components/ui/text';
import { quoted } from '@/features/expression/lib/quote';
import { getErrorMessage } from '@/lib/api/api-error';
import { haptics } from '@/lib/haptics';
import { useTokens } from '@/lib/use-tokens';

import { PROBLEM_REASONS, type ProblemReason, type ProblemTarget } from '../api';
import { useReportProblem } from '../hooks';

type Reason = { id: ProblemReason; label: string };

/**
 * Tells the team that something the AI made is offensive or wrong, without
 * leaving the app: what's wrong, then a note if the listener wants to add one.
 */
export function ReportProblemSheet({ target, onClose }: { target: ProblemTarget | null; onClose: () => void }) {
  const [reason, setReason] = useState<Reason | null>(null);
  const close = () => {
    setReason(null);
    onClose();
  };
  return (
    <ActionSheet visible={!!target} onClose={close} title={reason?.label ?? 'What’s wrong?'}>
      {target ? (
        reason ? (
          <Details target={target} reason={reason} onDone={close} />
        ) : (
          <Reasons target={target} onPick={setReason} />
        )
      ) : null}
    </ActionSheet>
  );
}

function Reasons({ target, onPick }: { target: ProblemTarget; onPick: (reason: Reason) => void }) {
  const t = useTokens();
  return (
    <View>
      {target.text ? (
        <View className="mb-1 rounded-2xl bg-surface-secondary px-4 py-3">
          <Text className="text-[15px] leading-[23px]" numberOfLines={3}>{quoted(target.text)}</Text>
        </View>
      ) : (
        <Text variant="caption" className="mb-1">Tell us about anything the AI made: audio, a translation, captions or a post.</Text>
      )}
      {PROBLEM_REASONS.map((r) => (
        <SheetAction key={r.id} icon={<Flag size={18} color={t.muted} />} label={r.label} onPress={() => onPick(r)} />
      ))}
    </View>
  );
}

function Details({ target, reason, onDone }: { target: ProblemTarget; reason: Reason; onDone: () => void }) {
  const t = useTokens();
  const { toast } = useToast();
  const report = useReportProblem();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const trimmed = note.trim();
  // With no line to go on, "something else" needs a few words
  const needsNote = reason.id === 'other' && !target.text;

  return (
    <View className="gap-3">
      <TextInput
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={500}
        placeholder={needsNote ? 'What went wrong?' : 'Add a note (optional)'}
        placeholderTextColor={t.muted}
        accessibilityLabel="Note"
        className="min-h-24 rounded-2xl border border-field-border bg-field px-4 py-3 font-sans text-[16px] text-foreground"
        textAlignVertical="top"
      />
      <Text variant="caption">Only the voiceCraftee team sees this, along with your email{target.text ? ' and this line' : ''}.</Text>
      <InlineAlert message={error} />
      <PrimaryButton
        label="Send report"
        isLoading={report.isPending}
        isDisabled={needsNote && !trimmed}
        onPress={() => {
          setError(null);
          report.mutate(
            { ...target, reason: reason.id, note: trimmed || undefined },
            {
              onSuccess: () => {
                haptics.success();
                toast.show({ label: 'Thanks for telling us', description: 'We’ll take a look.' });
                onDone();
              },
              onError: (e) => setError(getErrorMessage(e)),
            },
          );
        }}
      />
    </View>
  );
}
