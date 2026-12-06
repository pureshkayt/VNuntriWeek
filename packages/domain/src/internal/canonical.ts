/**
 * Детерминированное каноническое представление данных и хэш.
 *
 * Используется для:
 *  - inputChecksum рациона (идентификация «того же самого» входа);
 *  - идемпотентных ключей;
 *  - стабильной разбивки ties без Math.random (важно для тестов и повторов).
 *
 * Алгоритм: FNV-1a 64-bit (две 32-битные цепи) поверх канонического JSON
 * (ключи объектов сортируются, undefined выкидываются, Date → ISO).
 */

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function normalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? roundForHash(value) : null;
  }
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => normalize(item));
  if (value instanceof Map) {
    return [...value.entries()]
      .map(([k, v]) => [String(k), normalize(v)] as const)
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }
  if (value instanceof Set) {
    return [...value].map((item) => normalize(item)).sort(compareStrings);
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort();
    const out: Record<string, unknown> = {};
    for (const key of keys) out[key] = normalize(record[key]);
    return out;
  }
  return String(value);
}

function compareStrings(a: unknown, b: unknown): number {
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function roundForHash(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function fnv1a32(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h = (h ^ input.charCodeAt(i)) >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 64-битный хэш из двух независимых 32-битных цепей FNV-1a. */
export function fnv1a64(input: string): string {
  const a = fnv1a32(input, 0x811c9dc5);
  const b = fnv1a32(`${input}\u0000${input.length}`, 0x01000193);
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

export function checksum(value: unknown): string {
  return fnv1a64(canonicalJson(value));
}

/** Стабильный «случайный» порядок по ключу: без Math.random, воспроизводим. */
export function stableHashOrder(key: string): number {
  const hex = fnv1a64(key);
  return parseInt(hex.slice(0, 8), 16);
}
