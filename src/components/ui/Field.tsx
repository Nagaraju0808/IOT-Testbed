import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface FieldProps {
  label: ReactNode;
  help?: ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

/** Label + control + help/error text, wired up for screen readers. */
export function Field({ label, help, error, required, className = '', children }: FieldProps) {
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [helpId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="lbl">
        {label}
        {required && <span className="ml-0.5 text-coral" aria-hidden="true">*</span>}
      </label>
      {children(id, describedBy)}
      {help && !error && (
        <p id={helpId} className="text-xs text-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-xs font-medium text-coral">
          {error}
        </p>
      )}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; help?: ReactNode; error?: string | null; mono?: boolean; wrapClass?: string };

export function TextField({ label, help, error, required, mono, wrapClass, className = '', ...rest }: InputProps) {
  return (
    <Field label={label} help={help} error={error} required={required} className={wrapClass}>
      {(id, describedBy) => (
        <input
          id={id}
          className={`inp ${mono ? 'font-mono' : ''} ${className}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          required={required}
          {...rest}
        />
      )}
    </Field>
  );
}

type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: ReactNode; help?: ReactNode; error?: string | null; mono?: boolean; wrapClass?: string };

export function TextAreaField({ label, help, error, required, mono, wrapClass, className = '', rows = 3, ...rest }: AreaProps) {
  return (
    <Field label={label} help={help} error={error} required={required} className={wrapClass}>
      {(id, describedBy) => (
        <textarea
          id={id}
          rows={rows}
          className={`inp ${mono ? 'font-mono text-[13px]' : ''} ${className}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          required={required}
          {...rest}
        />
      )}
    </Field>
  );
}

export interface Option {
  value: string;
  label: string;
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: ReactNode;
  options: Option[];
  help?: ReactNode;
  error?: string | null;
  placeholder?: string;
  wrapClass?: string;
};

export function SelectField({ label, options, help, error, required, placeholder, wrapClass, className = '', ...rest }: SelectProps) {
  return (
    <Field label={label} help={help} error={error} required={required} className={wrapClass}>
      {(id, describedBy) => (
        <select
          id={id}
          className={`inp ${className}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          required={required}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Checkbox({ label, checked, onChange, help, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; help?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-2.5 text-sm text-ink-2 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 flex-none accent-[#2EE6C8]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {label}
        {help && <span className="block text-xs text-muted">{help}</span>}
      </span>
    </label>
  );
}

/** Toggle chips (multi-select), as used for "Devices active" in the mockups. */
export function ChipSelect({
  label,
  options,
  value,
  onChange,
  help,
  error,
  emptyText = 'Nothing to choose from yet.',
}: {
  label: ReactNode;
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  help?: ReactNode;
  error?: string | null;
  emptyText?: string;
}) {
  const id = useId();
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={error ? `${id}-err` : undefined}>
      <legend className="lbl mb-2">{label}</legend>
      {options.length === 0 && <p className="text-sm text-muted">{emptyText}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className={`h-[34px] rounded-full border px-3 text-[13px] font-medium ${
                on ? 'border-accent bg-accent/12 text-accent' : 'border-line-strong text-ink-3 hover:bg-hover'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {help && !error && <p className="text-xs text-muted">{help}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-xs font-medium text-coral">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Segmented control (single choice). */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: ReactNode; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="lbl">{label}</span>
      <div role="radiogroup" className="flex gap-1 rounded-[10px] border border-line-strong bg-field p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={`h-8 flex-1 rounded-[7px] text-[13px] font-semibold ${value === o.value ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:bg-hover'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
