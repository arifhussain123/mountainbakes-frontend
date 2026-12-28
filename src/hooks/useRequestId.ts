import { useCallback, useRef } from 'react';

/** A v4 UUID, which the API requires. `crypto.randomUUID` is missing on plain http. */
function newUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * An id for a save, kept while the same details are being sent and replaced when
 * they change. A retry after a lost reply therefore reuses its id, and the server
 * books it once. Call `done` after a success, so entering the same details again
 * on purpose counts as a new entry.
 */
export function useRequestId() {
  const last = useRef<{ key: string; id: string } | null>(null);
  const idFor = useCallback((details: unknown): string => {
    const key = JSON.stringify(details);
    if (last.current?.key !== key) last.current = { key, id: newUuid() };
    return last.current.id;
  }, []);
  const done = useCallback(() => { last.current = null; }, []);
  return { idFor, done };
}
