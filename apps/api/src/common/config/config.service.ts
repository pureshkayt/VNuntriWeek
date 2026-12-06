import { loadConfig, type AppConfig } from './env.js';

export const CONFIG_TOKEN = 'APP_CONFIG';

/** Типизированный доступ к окружению. Единственный источник конфигурации в приложении. */
export class ConfigService {
  constructor(readonly env: AppConfig) {}

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  get isTest(): boolean {
    return this.env.NODE_ENV === 'test';
  }

  get cookieSecure(): boolean {
    return this.env.COOKIE_SECURE;
  }
}

export const createConfigService = (): ConfigService => new ConfigService(loadConfig());
