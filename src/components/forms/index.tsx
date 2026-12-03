import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { InfoHint } from '@/components/common';

/** Поля ввода с валидацией и русскими подписями. */

function toEditableText(value: number): string {
  if (!Number.isFinite(value)) return '';
  return String(value);
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  error,
  hint,
  disabled = false,
  testId,
  hintText,
}: {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  error?: string;
  hint?: ReactNode;
  disabled?: boolean;
  testId?: string;
  hintText?: string;
}): JSX.Element {
  const [text, setText] = useState(() => toEditableText(value));
  const id = useId();

  // Синхронизация с внешним значением (переключение реализации, сброс параметров).
  useEffect(() => {
    setText(toEditableText(value));
  }, [value]);

  const commit = (raw: string): void => {
    const normalized = raw.replace(',', '.').trim();
    if (normalized === '' || normalized === '-' || normalized === '.' || normalized === '-.') return;
    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      onChange(parsed);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="field-label" htmlFor={id}>
        {label}
        {hintText ? <InfoHint text={hintText} /> : null}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className={`field-input ${error ? 'field-input-invalid' : ''}`}
        value={text}
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        aria-invalid={error ? true : undefined}
        data-testid={testId}
        onChange={(event) => {
          setText(event.target.value);
          commit(event.target.value);
        }}
        onBlur={(event) => {
          const normalized = event.target.value.replace(',', '.').trim();
          const parsed = Number(normalized);
          if (!Number.isFinite(parsed)) setText(toEditableText(value));
        }}
      />
      {hint ? <span className="text-xs text-ink-faint">{hint}</span> : null}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  disabled = false,
  testId,
}: {
  label: ReactNode;
  value: T;
  options: readonly { readonly value: T; readonly label: string }[];
  onChange: (value: T) => void;
  hint?: ReactNode;
  disabled?: boolean;
  testId?: string;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="field-input"
        value={value}
        disabled={disabled}
        data-testid={testId}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <span className="text-xs text-ink-faint">{hint}</span> : null}
    </div>
  );
}

export function ToggleField({
  label,
  checked,
  onChange,
  hint,
  disabled = false,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: ReactNode;
  disabled?: boolean;
}): JSX.Element {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 rounded border-surface-border text-accent focus:ring-accent/40"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="font-medium text-ink">{label}</span>
        {hint ? <span className="block text-xs text-ink-faint">{hint}</span> : null}
      </span>
    </label>
  );
}
