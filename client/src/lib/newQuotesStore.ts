// Count of quote requests nobody opened yet.
//
// The topbar shows it next to the Quote Requests tab, while the quotes page is
// the one that knows the data. A tiny external store keeps the two in step
// without a context provider around the whole app.
import { useSyncExternalStore } from 'react';

let count = 0;
const listeners = new Set<() => void>();

export const newQuotesStore = {
  get: () => count,
  set: (next: number) => {
    const safe = Number.isFinite(next) ? Math.max(0, Math.trunc(next)) : 0;
    if (safe === count) return;
    count = safe;
    for (const listener of listeners) listener();
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Re-renders the caller whenever the unread quote count changes. */
export function useNewQuotesCount(): number {
  return useSyncExternalStore(newQuotesStore.subscribe, newQuotesStore.get, newQuotesStore.get);
}
