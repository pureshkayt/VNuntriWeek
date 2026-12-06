'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { ApiErrorNotice, Button, Card, Field, PageHeader, TextInput } from '../../components/ui';
import { getApi } from '../../lib/client-api';

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await getApi().auth.login({ email, password });
      // Кэш анонимного просмотра больше не действителен.
      queryClient.clear();
      router.replace('/app');
      router.refresh();
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <PageHeader title="Вход" subtitle="Рацион, нормы и настройки привязаны к аккаунту: войдите, чтобы продолжить с того же места." />
      <Card>
        <form className="space-y-3" onSubmit={onSubmit}>
          {error ? <ApiErrorNotice error={error} /> : null}
          <Field label="Email">
            <TextInput type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Пароль">
            <TextInput
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button type="submit" disabled={pending}>
            {pending ? 'Входим...' : 'Войти'}
          </Button>
          <p className="text-sm text-slate-600">
            Нет аккаунта?{' '}
            <Link className="text-teal-700 underline" href="/register">
              Создать
            </Link>
            {' · '}
            <Link className="text-teal-700 underline" href="/forgot-password">
              Забыли пароль?
            </Link>
            {' · '}
            <Link className="text-teal-700 underline" href="/guest">
              Как гость
            </Link>
          </p>
        </form>
      </Card>
    </main>
  );
}
