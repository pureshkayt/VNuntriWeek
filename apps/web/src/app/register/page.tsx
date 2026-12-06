'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { PRIVACY } from '@nutriweek/shared';
import { useState, type FormEvent } from 'react';

import { ApiErrorNotice, Button, Card, Field, PageHeader, TextInput } from '../../components/ui';
import { getApi } from '../../lib/client-api';

function localTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
  } catch {
    return 'Europe/Moscow';
  }
}

export default function RegisterPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  const passwordsMismatch = passwordConfirm.length > 0 && password !== passwordConfirm;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== passwordConfirm) {
      setError(new Error('Пароли не совпадают — проверьте поле «Повторите пароль».'));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await getApi().auth.register({
        email,
        password,
        displayName,
        timezone: localTimezone(),
        consentAccepted: true,
        consentVersion: PRIVACY.consentVersion,
      });
      queryClient.clear();
      router.replace('/onboarding');
      router.refresh();
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <PageHeader
        title="Регистрация"
        subtitle="Пароль не короче 10 символов. Согласие обязательно: сервис хранит профиль, вес и ограничения."
      />
      <Card>
        <form className="space-y-3" onSubmit={onSubmit}>
          {error ? <ApiErrorNotice error={error} /> : null}
          <Field label="Имя" hint="Как обращаться к вам в приложении">
            <TextInput name="displayName" required minLength={2} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
          <Field label="Email">
            <TextInput type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Пароль" hint="Минимум 10 символов">
            <TextInput
              type="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field
            label="Повторите пароль"
            hint={passwordsMismatch ? undefined : 'Введите тот же пароль ещё раз — защита от опечаток'}
            error={passwordsMismatch ? 'Пароли не совпадают' : undefined}
          >
            <TextInput
              type="password"
              name="passwordConfirm"
              autoComplete="new-password"
              required
              minLength={10}
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
            />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              Согласен на обработку персональных данных (версия {PRIVACY.consentVersion}): дата рождения, рост, вес, активность и
              ограничения используются только для расчёта рациона.
            </span>
          </label>
          <Button type="submit" disabled={pending || !consent}>
            {pending ? 'Создаём аккаунт...' : 'Создать аккаунт'}
          </Button>
          <p className="text-sm text-slate-600">
            Уже есть аккаунт?{' '}
            <Link className="text-teal-700 underline" href="/login">
              Войти
            </Link>
            {' · '}
            <Link className="text-teal-700 underline" href="/guest">
              Попробовать как гость
            </Link>
          </p>
        </form>
      </Card>
    </main>
  );
}
