import Link from 'next/link';

export function Brand({ href = '/' }: { href?: string }) {
  return <Link className="brand" href={href} aria-label="NutriWeek — на главную">
    <svg viewBox="0 0 42 42" width="36" height="36" aria-hidden="true">
      <rect width="42" height="42" rx="13" fill="#284c38"/>
      <path d="M9 21c7-1 12 3 12 12-7 0-12-5-12-12Z" fill="#ffb787"/>
      <path d="M20 31C17 17 24 11 34 9c1 11-2 20-14 22Z" fill="#d2eb86"/>
      <path d="m18 34 11-18" fill="none" stroke="#284c38" strokeWidth="1.8"/>
    </svg>
    <span>Nutri<span className="brand-week">Week</span></span>
  </Link>;
}
