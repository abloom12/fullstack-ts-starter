import { createFormHook, createFormHookContexts } from '@tanstack/react-form';
import { useId } from 'react';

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
        <button className="primary" type="submit" disabled={pending}>
          {pending ? pendingLabel : label}
        </button>
      )}
    </form.Subscribe>
  );
}

const { fieldContext, formContext, useFieldContext, useFormContext } =
  createFormHookContexts();

interface TextFieldProps {
  label: string;
  type?: 'text' | 'email' | 'password';
  autoComplete: string;
  hint?: string;
}

function TextField({
  label,
  type = 'text',
  autoComplete,
  hint,
}: TextFieldProps) {
  const id = useId();
  const field = useFieldContext<string>();
  const error = field.state.meta.errors[0]?.message;
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        name={field.name}
        autoComplete={autoComplete}
        required
        aria-invalid={!!error}
        aria-describedby={error || hint ? id + '-help' : undefined}
        value={field.state.value}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      />
      {error || hint ? (
        <p
          className="mt-1.5 text-sm"
          id={id + '-help'}
          role={error ? 'alert' : undefined}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField },
  formComponents: { Submit },
});
