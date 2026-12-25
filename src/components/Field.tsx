// A labelled control with an optional hint and a validation message that screen readers announce.
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from './ui/input';
import { NativeSelect } from './ui/native-select';
import { Textarea } from './ui/textarea';

interface FieldText {
  label: string;
  hint?: string;
  error?: string;
}

function Field({ id, label, hint, error, children }: FieldText & { id: string; children: ReactNode }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      <p className="field-error" id={`${id}-error`} role="alert">{error}</p>
    </div>
  );
}

/** Adds the field's own hint and error to whatever description the caller already gave. */
const describe = (id: string, { hint, error }: FieldText, own: Pick<ComponentProps<'input'>, 'aria-describedby' | 'aria-invalid'>) => ({
  'aria-describedby': [own['aria-describedby'], hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
  'aria-invalid': error ? true : own['aria-invalid'],
});

export function TextField({ label, hint, error, ...props }: FieldText & ComponentProps<'input'>) {
  const generated = useId();
  const id = props.id ?? generated;
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <Input {...props} id={id} {...describe(id, { label, hint, error }, props)} />
    </Field>
  );
}

export function TextArea({ label, hint, error, ...props }: FieldText & ComponentProps<'textarea'>) {
  const generated = useId();
  const id = props.id ?? generated;
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <Textarea rows={4} {...props} id={id} {...describe(id, { label, hint, error }, props)} />
    </Field>
  );
}

export function SelectField({ label, hint, error, children, ...props }: FieldText & ComponentProps<'select'>) {
  const generated = useId();
  const id = props.id ?? generated;
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <NativeSelect {...props} id={id} {...describe(id, { label, hint, error }, props)}>{children}</NativeSelect>
    </Field>
  );
}
