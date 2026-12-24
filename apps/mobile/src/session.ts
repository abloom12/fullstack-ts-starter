import {
  queryOptions,
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { auth } from './auth';

type Session = { id: string; expiresAt: Date } | null | 'unconfirmed';

export function confirmedSessionId(session: Session | undefined) {
  return session === 'unconfirmed' ? undefined : session?.id;
}

export const sessionOptions = queryOptions({
  queryKey: ['session'],
  retry: false,
  async queryFn({ client, queryKey }): Promise<Session> {
    if (!(await auth.getCookie())) return clearPrivateData(client);
    const { data, error } = await auth.getSession();
    if (error && error.status !== 401) throw error;
    if (!data) return clearPrivateData(client);
    const { id, expiresAt } = data.session;
    const previous = client.getQueryData<Session>(queryKey);
    if (previous && previous !== 'unconfirmed' && previous.id !== id)
      clearPrivateData(client);
    return { id, expiresAt };
  },
});

export function endSessionIfCurrent(
  client: QueryClient,
  sessionId: string | undefined,
) {
  const current = client.getQueryData(sessionOptions.queryKey);
  if (sessionId && confirmedSessionId(current) === sessionId)
    endSession(client);
}

export function endSession(
  client: QueryClient,
  reason: 'unconfirmed' | null = null,
) {
  void client.cancelQueries();
  client.setQueryData(sessionOptions.queryKey, reason);
  clearPrivateData(client);
}

function clearPrivateData(client: QueryClient) {
  client.removeQueries({
    predicate: (query) => query.queryKey[0] !== sessionOptions.queryKey[0],
  });
  client.getMutationCache().clear();
  return null;
}

export function useMobileSession() {
  const client = useQueryClient();
  const session = useQuery(sessionOptions);
  const { data, refetch } = session;
  useEffect(() => {
    if (!data || data === 'unconfirmed') return;
    const timer = setTimeout(
      () => endSession(client),
      data.expiresAt.getTime() - Date.now(),
    );
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [client, data, refetch]);
  return session;
}
