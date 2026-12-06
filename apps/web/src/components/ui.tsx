import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

import { issuesFromError, messageFromError, retryAfterText } from '../lib/errors';

export type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info';

const BADGE_TONE: Record<Tone, string> = {
  neutral: 'bg-slate-200 text-slate-800',
  ok: 'bg-emerald-100 text-emerald-900',
  warn: 'bg-amber-100 text-amber-900',
  danger: 'bg-rose-100 text-rose-900',
  info: 'bg-sky-100 text-sky-900',
};

const ALERT_TONE: Record<Tone, string> = {
  neutral: 'border-slate-300 bg-white',
  ok: 'border-emerald-300 bg-emerald-50',
  warn: 'border-amber-300 bg-amber-50',
  danger: 'border-rose-300 bg-rose-50',
  info: 'border-sky-300 bg-sky-50',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE_TONE[tone]}`}>{children}</span>;
}

export function Alert({ tone = 'neutral', title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <div className={`rounded-lg border p-3 text-sm ${ALERT_TONE[tone]}`} role={tone === 'danger' ? 'alert' : undefined}>
      {title ? <p className="mb-1 font-semibold">{title}</p> : null}
      <div className="space-y-1">{children}</div>
    </div>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {title ? (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {description ? <p className="mt-0.5 text-sm text-slate-600">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
      {error ? <span className="mt-1 block text-xs text-rose-700">{error}</span> : null}
    </label>
  );
}

const CONTROL =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none';

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL} ${className ?? ''}`} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${CONTROL} ${className ?? ''}`} {...props} />;
}

export function Button({
  tone = 'primary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'danger' }) {
  const tones: Record<string, string> = {
    primary: 'bg-teal-700 text-white hover:bg-teal-800',
    secondary: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50',
    danger: 'bg-rose-700 text-white hover:bg-rose-800',
  };
  return (
    <button
      className={`rounded-lg px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${tones[tone]} ${className ?? ''}`}
      {...props}
    />
  );
}

export function Spinner({ text }: { text: string }) {
  return (
    <p className="text-sm text-slate-500" role="status">
      {text}
    </p>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
      <p className="font-medium text-slate-800">{title}</p>
      <div className="mt-1 space-y-2">{children}</div>
    </div>
  );
}

/** Показывает ровно то, что вернул API: сообщение, поля с ошибками и подсказку про rate limit. */
export function ApiErrorNotice({ error }: { error: unknown }) {
  const issues = issuesFromError(error);
  const retry = retryAfterText(error);

  return (
    <Alert tone="danger" title={messageFromError(error)}>
      {retry ? <p className="text-slate-700">{retry}</p> : null}
      {issues.length > 0 ? (
        <ul className="list-disc pl-5 text-slate-700">
          {issues.map((issue) => (
            <li key={`${issue.path}-${issue.message}`}>
              <span className="font-mono text-xs">{issue.path}</span>: {issue.message}
            </li>
          ))}
        </ul>
      ) : null}
    </Alert>
  );
}
