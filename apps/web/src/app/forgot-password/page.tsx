'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { Alert, ApiErrorNotice, Button, Card, Field, PageHeader, TextInput } from '../../components/ui';
import { getApi } from '../../lib/client-api';

/**
 * Восстановление пароля. Сервер отправит ссылку только если настроен почтовый
 * канал (SMTP_HOST/MAIL_FROM); без него операция честно отвечает отказом —
 * пароль в таком случае сбрасывает администратор. Мы не имитируем отправку.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await getApi().auth.requestPasswordReset({ email });
      setSent(true);
    } catch (caught) {
      setError(caught);
      setSent(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <PageHeader
        title="Восстановление пароля"
        subtitle="Введите email аккаунта: если почтовый канал настроен, пришлём ссылку для смены пароля."
      />
      <Card>
        <form className="space-y-3" onSubmit={onSubmit}>
          {error ? <ApiErrorNotice error={error} /> : null}
          {sent ? (
            <Alert tone="ok">
              <p>
                Если аккаунт с таким email существует, письмо со ссылкой отправлено. Проверьте почту (и папку «Спам»).
              </p>
            </Alert>
          ) : null}
          <Field label="Email">
            <TextInput type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" disabled={pending}>
            {pending ? 'Отправляем…' : 'Восстановить пароль'}
          </Button>
          <p className="text-sm text-slate-600">
            Почтовый канал на сервере может быть не настроен — тогда сервис честно ответит отказом, и пароль сбросит
            администратор.{' '}
            <Link className="text-teal-700 underline" href="/login">
              Вернуться ко входу
            </Link>
          </p>
        </form>
      </Card>
    </main>
  );
}