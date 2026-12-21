import { profileUpdateSchema, type Profile } from '@acme/core/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useTRPC } from './app';
import { useAppForm } from './form';

function ProfileForm({ profile }: { profile: Profile }) {
  const trpc = useTRPC();
  const client = useQueryClient();
  const save = useMutation(trpc.profile.update.mutationOptions());
  const form = useAppForm({
    defaultValues: { name: profile.name },
    validators: { onSubmit: profileUpdateSchema },
    onSubmit: async ({ value, formApi }) => {
      const saved = await save.mutateAsync(value).catch(() => null);
      if (!saved) return;
      client.setQueryData(trpc.profile.get.queryKey(), saved);
      void client.invalidateQueries(trpc.viewer.queryFilter());
      formApi.reset({ name: saved.name });
    },
  });
  return (
    <>
      <p>{profile.email}</p>
      <form
        noValidate
        onChange={() => save.reset()}
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <fieldset disabled={save.isPending}>
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" autoComplete="name" />}
          </form.AppField>
        </fieldset>
        {save.isSuccess && <p role="status">Profile saved.</p>}
        {save.isError && (
          <p role="alert">
            {save.error.data?.code === 'BAD_REQUEST'
              ? 'Check your name and try again.'
              : 'Could not save your profile. Please try again.'}
          </p>
        )}
        <button className="primary" type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save changes'}
        </button>
      </form>
    </>
  );
}

export function ProfilePage() {
  const trpc = useTRPC();
  const profile = useQuery(
    trpc.profile.get.queryOptions(undefined, { retry: false }),
  );
  return (
    <>
      <h1>Edit profile</h1>
      {profile.isPending ? (
        <p role="status">Loading profile…</p>
      ) : profile.isError ? (
        <>
          <p role="alert">Could not load your profile.</p>
          <button type="button" onClick={() => void profile.refetch()}>
            Retry
          </button>
        </>
      ) : (
        <ProfileForm profile={profile.data} />
      )}
      <a className="mt-5 block w-fit" href="/home">
        Back to home
      </a>
    </>
  );
}
