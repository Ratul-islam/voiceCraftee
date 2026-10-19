import type { UseQueryResult } from '@tanstack/react-query';
import { CloudOff, RotateCw } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { ApiError, getErrorMessage } from '@/lib/api/api-error';
import { useTokens } from '@/lib/use-tokens';

import { PrimaryButton } from './primary-button';
import { Text } from './text';

interface LoadErrorProps {
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
}

/** A page whose content didn't arrive: says why and offers Try again, instead of an empty page or an endless spinner */
export function LoadError({ error, onRetry, retrying, className }: LoadErrorProps) {
  const t = useTokens();
  const offline = error instanceof ApiError && error.isNetworkError;

  return (
    <View accessibilityRole="alert" className={`items-center gap-2 px-8 py-10 ${className ?? ''}`}>
      <CloudOff size={28} color={t.muted} strokeWidth={1.8} />
      <Text variant="title" className="mt-1 text-center">{offline ? 'No connection' : 'Couldn’t load this'}</Text>
      <Text variant="caption" className="text-center">{getErrorMessage(error)}</Text>
      <PrimaryButton
        label="Try again"
        variant="secondary"
        size="md"
        className="mt-3"
        icon={<RotateCw size={16} color={t.foreground} />}
        isLoading={retrying}
        onPress={onRetry}
      />
    </View>
  );
}

interface LoadableProps<T> {
  query: UseQueryResult<T>;
  /** Shown until the first answer: placeholder shapes of what's coming */
  placeholder: ReactNode;
  children: (data: T) => ReactNode;
  className?: string;
}

/**
 * Data, or placeholders while it loads, or the error with Try again. Once
 * something has arrived it stays on screen through later refreshes.
 */
export function Loadable<T>({ query, placeholder, children, className }: LoadableProps<T>) {
  if (query.data !== undefined) return children(query.data);
  return <LoadingState query={query} placeholder={placeholder} className={className} />;
}

type QueryProgress = Pick<UseQueryResult, 'isError' | 'error' | 'isFetching' | 'refetch'>;

/** What stands where the data will be: placeholders while it loads, or the error with Try again */
export function LoadingState({ query, placeholder, className }: { query: QueryProgress; placeholder: ReactNode; className?: string }) {
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} className={className} />;
  return placeholder;
}
