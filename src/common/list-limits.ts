import { ConfigService } from '@nestjs/config';

export const POSTS_MAX_LIMIT_DEFAULT = 200;
export const NOTIFICATIONS_MAX_LIMIT_DEFAULT = 50;
export const NOTIFICATIONS_MAX_AGE_DAYS_DEFAULT = 5;

export function envPositiveInt(
  config: ConfigService,
  key: string,
  fallback: number,
): number {
  const raw = config.get<string>(key);
  const n = raw != null && raw !== '' ? Number(raw) : fallback;
  if (!Number.isFinite(n) || n < 1) {
    return fallback;
  }
  return Math.floor(n);
}

export function clampPageLimit(
  requested: number | undefined,
  max: number,
  fallback = 10,
): number {
  const base = requested ?? Math.min(fallback, max);
  return Math.min(Math.max(1, base), max);
}

/** Page size for this request so session total never exceeds lifetimeMax. */
export function lifetimePageSize(
  requested: number | undefined,
  consumed: number,
  lifetimeMax: number,
  defaultPage = 10,
): number {
  const remaining = lifetimeMax - consumed;
  if (remaining <= 0) {
    return 0;
  }
  return Math.min(
    clampPageLimit(requested, lifetimeMax, defaultPage),
    remaining,
  );
}
