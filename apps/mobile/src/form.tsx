import { createFormHook, createFormHookContexts } from '@tanstack/react-form';
import { useTheme } from 'expo-router';
import { type PropsWithChildren, useEffect } from 'react';
import {
  AccessibilityInfo,
  Button,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

function Submit({
  label,
  pendingLabel,
}: {
  label: string;
  pendingLabel: string;
}) {
  const form = useFormContext();
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(pending) => (
        <Button
          title={pending ? pendingLabel : label}
          disabled={pending}
          onPress={() => void form.handleSubmit()}
        />
      )}
    </form.Subscribe>
  );
}

const { fieldContext, formContext, useFieldContext, useFormContext } =
  createFormHookContexts();

export function Screen({
  title,
  children,
}: PropsWithChildren<{ title: string }>) {
  const { colors } = useTheme();
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.page}
    >
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        {title}
      </Text>
      {children}
    </ScrollView>
  );
}

export function Alert({ children }: { children: string }) {
  return <Status error>{children}</Status>;
}

export function Status({
  children,
  error = false,
}: {
  children: string;
  error?: boolean;
}) {
  const { dark, colors } = useTheme();
  useEffect(() => {
    if (Platform.OS === 'ios')
      AccessibilityInfo.announceForAccessibility(children);
  }, [children]);
  return (
    <Text
      accessibilityRole={error ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={{ color: error ? (dark ? '#ffacab' : '#a02020') : colors.text }}
    >
      {children}
    </Text>
  );
}

function TextField({ label, ...props }: TextInputProps & { label: string }) {
  const { colors } = useTheme();
  const field = useFieldContext<string>();
  const error = field.state.meta.errors[0]?.message;
  return (
    <View style={styles.field}>
      <Text style={{ color: colors.text }}>{label}</Text>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.text }]}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        value={field.state.value}
        onBlur={field.handleBlur}
        onChangeText={field.handleChange}
        {...props}
      />
      {error && <Alert>{error}</Alert>}
    </View>
  );
}

export const useAppForm = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField },
  formComponents: { Submit },
}).useAppForm;

const styles = StyleSheet.create({
  page: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    padding: 24,
    gap: 20,
  },
  title: { fontWeight: '700', fontSize: 26 },
  field: { gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    minHeight: 48,
    padding: 12,
    fontSize: 16,
  },
});
