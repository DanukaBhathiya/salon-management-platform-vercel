import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, type CurrentUser, restoreSession } from '../lib/api';

const KEY = ['session'];

/** The signed-in user, or null for a visitor. The server still authorizes every request. */
export function useSession() {
  return useQuery<CurrentUser | null>({
    queryKey: KEY,
    queryFn: async () => {
      try {
        return await restoreSession();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

export function useSetSession() {
  const client = useQueryClient();
  return (user: CurrentUser | null) => {
    // Never show one user's cached data to the next.
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== KEY[0] });
    client.setQueryData(KEY, user);
  };
}
