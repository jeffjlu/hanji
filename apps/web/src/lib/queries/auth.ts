import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CurrentUserResponse } from '@hanji/schemas';
import { getMe, login, logout, register } from '@/lib/api/client';
import { clearIdentity, readIdentity, writeIdentity } from '@/lib/auth/identity';
import { ApiError, NetworkError } from '../api/errors';

export const currentUserQueryKey = ['currentUser'] as const;

export function useCurrentUser() {
  return useQuery({
    queryKey: currentUserQueryKey,
    queryFn: async () => {
      try {
        const user = await getMe();
        writeIdentity(user);
        return user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          clearIdentity();
          return null;
        }
        // Returning (not throwing) skips the retries.
        const cached = error instanceof NetworkError ? readIdentity() : null;
        if (cached) return cached;
        throw error;
      }
    },
    retry: 3,
    // React Query otherwise pauses requests while offline, and the cache is never read.
    networkMode: 'always',
    refetchOnReconnect: true,
  });
}

function useSignIn<T>(
  mutationFn: (input: T) => Promise<CurrentUserResponse>,
  isPersistent: (input: T) => boolean = () => true
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => mutationFn(input),
    networkMode: 'always',
    onSuccess: (user, input) => {
      writeIdentity(user, isPersistent(input));
      queryClient.setQueryData(currentUserQueryKey, user);
    },
  });
}

export const useRegister = () => useSignIn(register);
export const useLogin = () => useSignIn(login, (input) => input.rememberMe ?? true);

export function useLogout() {
  const queryClient = useQueryClient();

  const signOutLocally = async () => {
    clearIdentity();
    await queryClient.cancelQueries();
    queryClient.setQueryData(currentUserQueryKey, null);
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== currentUserQueryKey[0],
    });
  };

  return useMutation({
    mutationFn: logout,
    networkMode: 'always',
    onSuccess: signOutLocally,
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 401) await signOutLocally();
    },
  });
}
