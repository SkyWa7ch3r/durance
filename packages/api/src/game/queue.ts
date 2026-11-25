const tails = new Map<string, Promise<unknown>>();

// Runs tasks for the same key one at a time, in order. A failed task doesn't block the next one.
export function serialised<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.then(task);
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key); // don't keep a map entry per finished session
  });
  return run;
}
