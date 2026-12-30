import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** Nothing is kept after leaving a page, so a form never starts from old values. */
export const useAdminQuery = <T>(key: unknown[], load: () => Promise<T>) => useQuery({ queryKey: ['admin', ...key], queryFn: load, gcTime: 0 });

export function useAdminMutation<T, V = void>(change: (value: V) => Promise<T>, onSuccess?: () => unknown) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await onSuccess?.();
      await client.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}
