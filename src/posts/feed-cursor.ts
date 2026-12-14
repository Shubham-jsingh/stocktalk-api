export interface FeedCursor {
  createdAt: string;
  id: string;
  /** Posts/notifications already returned in this pagination session. */
  consumed: number;
}

export function encodeFeedCursor(
  createdAt: Date,
  id: string,
  consumed?: number,
): string {
  const base = `${createdAt.toISOString()}|${id}`;
  const payload =
    consumed == null ? base : `${base}|${Math.max(0, Math.floor(consumed))}`;
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeFeedCursor(cursor: string): FeedCursor {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const parts = raw.split('|');
  if (parts.length === 3) {
    const [createdAt, id, consumedRaw] = parts;
    const consumed = Number(consumedRaw);
    if (
      !id ||
      Number.isNaN(Date.parse(createdAt)) ||
      !Number.isFinite(consumed) ||
      consumed < 0
    ) {
      throw new Error('Invalid cursor');
    }
    return { createdAt, id, consumed: Math.floor(consumed) };
  }
  if (parts.length === 2) {
    const [createdAt, id] = parts;
    if (!id || Number.isNaN(Date.parse(createdAt))) {
      throw new Error('Invalid cursor');
    }
    return { createdAt, id, consumed: 0 };
  }
  throw new Error('Invalid cursor');
}

export function nextLifetimeCursor(
  last: { createdAt: Date; id: string } | undefined,
  consumed: number,
  lifetimeMax: number,
  databaseHasMore: boolean,
): string | null {
  if (!last || !databaseHasMore || consumed >= lifetimeMax) {
    return null;
  }
  return encodeFeedCursor(last.createdAt, last.id, consumed);
}
