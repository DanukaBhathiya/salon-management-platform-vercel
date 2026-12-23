import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOutletContext } from 'react-router';
import type { CurrentUser } from '../lib/api';
import { salonApi } from './api';

export type Membership = CurrentUser['memberships'][number];

/** The business selected in the address bar. */
export function useBusiness() {
  const membership = useOutletContext<Membership>();
  return { ...membership, api: salonApi(membership.tenantId), base: `/manage/${membership.tenantId}` };
}

/**
 * Nothing is kept after leaving a page. A form fills its fields once, so opening it
 * with cached values could undo a newer change when saved.
 */
export function useBusinessQuery<T>(key: unknown[], load: () => Promise<T>) {
  const { tenantId } = useBusiness();
  return useQuery({ queryKey: ['business', tenantId, ...key], queryFn: load, gcTime: 0 });
}

/** Refreshes everything about the business afterwards, because the records depend on each other. */
export function useBusinessMutation<T, V = void>(change: (value: V) => Promise<T>, onSuccess?: () => unknown) {
  const { tenantId } = useBusiness();
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await onSuccess?.();
      await client.invalidateQueries({ queryKey: ['business', tenantId] });
    },
  });
}
