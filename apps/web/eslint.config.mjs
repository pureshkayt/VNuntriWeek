import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

import rootConfig from '../../eslint.config.mjs';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

/** Общие правила монорепо + правила Next.js (core-web-vitals). */
export default [...rootConfig, ...compat.config({ extends: ['next/core-web-vitals'] })];
