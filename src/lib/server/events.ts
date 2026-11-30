type Listener = (event: string, data: unknown, meta: { restaurantId: number; tableId?: number | null }) => void;

const g = globalThis as typeof globalThis & { __sseListeners?: Set<Listener> };
const listeners = g.__sseListeners ?? (g.__sseListeners = new Set<Listener>());

export function subscribeEvents(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitEvent(event: string, data: unknown, meta: { restaurantId?: number; tableId?: number | null } = {}): void {
  const m = { restaurantId: meta.restaurantId ?? 1, tableId: meta.tableId ?? null };
  for (const fn of listeners) {
    try {
      fn(event, data, m);
    } catch {
      // ignore disconnected listeners
    }
  }
}
