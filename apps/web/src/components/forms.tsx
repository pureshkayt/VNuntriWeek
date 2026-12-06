import type { LabelGroup } from '../lib/format';
import { labelOf } from '../lib/format';
import { Field, TextInput } from './ui';

/** Групповой выбор значений из справочника API. */
export function CheckboxGroup({
  options,
  values,
  onChange,
  labelGroup,
}: {
  options: readonly string[];
  values: readonly string[];
  onChange: (next: string[]) => void;
  labelGroup?: LabelGroup;
}) {
  const toggle = (code: string) =>
    onChange(values.includes(code) ? values.filter((item) => item !== code) : [...values, code]);

  return (
    <div className="grid gap-1 sm:grid-cols-2">
      {options.map((code) => (
        <label key={code} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={values.includes(code)} onChange={() => toggle(code)} />
          <span>{labelGroup ? labelOf(labelGroup, code) : code}</span>
        </label>
      ))}
    </div>
  );
}

export function SwitchField({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        {hint ? <span className="block text-xs text-slate-500">{hint}</span> : null}
      </span>
    </label>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  min,
  max,
  step = 1,
  required,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <TextInput type="number" inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} {...(min !== undefined ? { min } : {})} {...(max !== undefined ? { max } : {})} step={step} required={required} />
    </Field>
  );
}

/** Список строк (личные исключения, списки): один элемент в строке. */
export function TextListField({
  label,
  values,
  onChange,
  hint,
  placeholder,
}: {
  label: string;
  values: readonly string[];
  onChange: (next: string[]) => void;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="space-y-2">
        {values.map((value, index) => (
          // Ключ по позиции: по значению React перемонтировал бы поле на каждом
          // вводе символа и терял фокус.
          <div key={`row-${index}`} className="flex gap-2">
            <TextInput
              value={value}
              placeholder={placeholder}
              onChange={(event) => onChange(values.map((item, i) => (i === index ? event.target.value : item)))}
            />
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-2 text-sm text-slate-600"
              onClick={() => onChange(values.filter((_, i) => i !== index))}
            >
              удалить
            </button>
          </div>
        ))}
        <button type="button" className="rounded-lg border border-slate-300 px-2 py-1 text-sm" onClick={() => onChange([...values, ''])}>
          добавить строку
        </button>
      </div>
    </Field>
  );
}
