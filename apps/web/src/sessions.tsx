import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { endSession } from './app';
import { auth } from './auth';

export function Sessions() {
  const client = useQueryClient();
  const current = auth.useSession().data?.session.id;
  const sessions = useQuery({
    queryKey: ['sessions', current],
    enabled: !!current,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await auth.listSessions();
      if (error?.status === 401) endSession(client, 'expired');
      if (error) throw error;
      return data;
    },
  });
  const revoke = useMutation({
    gcTime: 0,
    mutationFn: async (token: string) => {
      const { data, error } = await auth.revokeSession({ token });
      if (error?.status === 401) endSession(client, 'expired');
      if (error || !data.status) throw new Error('Revocation failed');
    },
    onSuccess: () => sessions.refetch(),
  });

  return (
    <>
      <h1>Active sessions</h1>
      {sessions.isPending && <p role="status">Loading sessions…</p>}
      {sessions.isError &&
        ('code' in sessions.error &&
        sessions.error.code === 'SESSION_NOT_FRESH' ? (
          <p role="alert">Sign out and sign in again to manage sessions.</p>
        ) : (
          <>
            <p role="alert">Could not load sessions.</p>
            <button type="button" onClick={() => void sessions.refetch()}>
              Retry
            </button>
          </>
        ))}
      {revoke.isPending && <p role="status">Revoking session…</p>}
      {revoke.isError && (
        <p role="alert">Could not revoke session. Please try again.</p>
      )}
      {sessions.isSuccess && (
        <ul>
          {sessions.data.map(({ id, userAgent, createdAt, token }) => {
            const device = userAgent || 'Unknown device';
            const time = createdAt.toLocaleString();
            return (
              <li className="mt-5 grid gap-1" key={id}>
                {id === current && <strong>Current session</strong>}
                <p>{device}</p>
                <p className="text-sm">Signed in {time}</p>
                {id !== current && (
                  <button
                    type="button"
                    className="w-fit py-2"
                    aria-label={`Revoke session for ${device} signed in ${time}`}
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(token)}
                  >
                    Revoke session
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {revoke.isSuccess && <p role="status">Session revoked.</p>}
      <a className="mt-5 block w-fit" href="/home">
        Back to home
      </a>
    </>
  );
}
