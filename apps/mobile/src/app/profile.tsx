import { profileUpdateSchema } from '@acme/core/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from 'expo-router';
import { Button, Text } from 'react-native';

import { Alert, Screen, Status, useAppForm } from '../form';
import { useTRPC } from '../trpc';

export default function Profile() {
  const trpc = useTRPC();
  const { colors } = useTheme();
  const profile = useQuery(
    trpc.profile.get.queryOptions(undefined, { retry: false }),
  );
  const client = useQueryClient();
  const save = useMutation(
    trpc.profile.update.mutationOptions({
      onSuccess: () => {
        void client.invalidateQueries(trpc.viewer.queryFilter());
      },
    }),
  );
  const form = useAppForm({
    defaultValues: { name: profile.data?.name ?? '' },
    validators: { onSubmit: profileUpdateSchema },
    listeners: { onChange: () => save.reset() },
    onSubmit: ({ value, formApi }) => {
      save.mutate(profileUpdateSchema.parse(value), {
        onSuccess(saved) {
          client.setQueryData(trpc.profile.get.queryKey(), saved);
          formApi.reset({ name: saved.name });
        },
      });
    },
  });
  return (
    <Screen title="Edit profile">
      {profile.isPending ? (
        <Status>Loading profile…</Status>
      ) : profile.isError ? (
        <>
          <Alert>Could not load your profile.</Alert>
          <Button title="Retry" onPress={() => void profile.refetch()} />
        </>
      ) : (
        <>
          <Text style={{ color: colors.text }}>{profile.data.email}</Text>
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label="Name"
                editable={!save.isPending}
                autoComplete="name"
                autoCapitalize="words"
              />
            )}
          </form.AppField>
          {save.isSuccess && <Status>Profile saved.</Status>}
          {save.isError && (
            <Alert>
              {save.error.data?.code === 'BAD_REQUEST'
                ? 'Check your name and try again.'
                : 'Could not save your profile. Please try again.'}
            </Alert>
          )}
          <Button
            title={save.isPending ? 'Saving…' : 'Save changes'}
            disabled={save.isPending}
            onPress={() => void form.handleSubmit()}
          />
        </>
      )}
    </Screen>
  );
}
