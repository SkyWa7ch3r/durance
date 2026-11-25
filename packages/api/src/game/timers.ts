const pending = new Map<string, ReturnType<typeof setTimeout>>();

export function cancel(key: string) {
  const timer = pending.get(key);
  if (timer) {
    clearTimeout(timer);
    pending.delete(key);
  }
}

// Runs `fn` at `at` (immediately if that's already past). One timer per key: scheduling again replaces it.
export function scheduleAt(key: string, at: Date, fn: () => void) {
  cancel(key);
  const delay = Math.max(0, at.getTime() - Date.now());
  pending.set(
    key,
    setTimeout(() => {
      pending.delete(key);
      fn();
    }, delay),
  );
}

export const hasPending = (key: string) => pending.has(key);
