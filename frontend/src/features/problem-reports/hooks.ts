import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { problemReportsApi } from './api';

const problemReportsKey = ['problem-reports'] as const;

export function useReportProblem() {
  return useMutation({ mutationFn: problemReportsApi.report });
}

/** For the team: reports nobody has dealt with yet */
export function useOpenProblemReports() {
  return useQuery({ queryKey: problemReportsKey, queryFn: problemReportsApi.open });
}

export function useResolveProblemReport() {
  const client = useQueryClient();
  return useMutation({ mutationFn: problemReportsApi.resolve, onSettled: () => void client.invalidateQueries({ queryKey: problemReportsKey }) });
}
