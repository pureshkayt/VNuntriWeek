import { argon2id, hash, needsRehash, verify } from 'argon2';
import { Injectable } from '@nestjs/common';

import { randomToken } from './crypto.js';

export const PASSWORD_SERVICE_TOKEN = 'PASSWORD_SERVICE';

/**
 * Argon2id — параметры по рекомендации OWASP (m=19456 KiB, t=2, p=1).
 * Хэши паролей в логи и ответы не попадают нигде.
 */
const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      // Повреждённый/не-argon2 хэш в базе: считаем проверку проваленной, а не падаем.
      return false;
    }
  }

  /**
   * Проверка «для пустого места» при отсутствии пользователя.
   * Нужна, чтобы ответ «нет такого email» и «неверный пароль» занимали одинаковое время.
   */
  async verifyDummy(password: string): Promise<void> {
    const fakeHash = await hash(randomToken(24), ARGON2_OPTIONS);
    await verify(fakeHash, password);
  }

  async needsRehash(passwordHash: string): Promise<boolean> {
    try {
      return needsRehash(passwordHash, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }
}
