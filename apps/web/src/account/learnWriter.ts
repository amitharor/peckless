// Reuse a persistent writer slot across visits, but never let concurrent tabs
// increment the same writer. The fallback favors correctness over compactness.
let writer = "";
let lease: Promise<void> | undefined;

export function learnWriter(): string {
  writer ||= crypto.randomUUID();
  return writer;
}

export function prepareLearnWriter(): Promise<void> {
  lease ??= chooseWriter();
  return lease;
}

async function chooseWriter(): Promise<void> {
  if (!navigator.locks) return;
  for (let slot = 0; slot < 32; slot++) {
    const key = `peckless.learn.writer.${slot}`;
    const acquired = await new Promise<boolean>((resolve) => {
      void navigator.locks
        .request(key, { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve(false);
            return;
          }
          try {
            const id = window.localStorage.getItem(key) ?? crypto.randomUUID();
            window.localStorage.setItem(key, id);
            writer = id;
          } catch {
            // Storage can be disabled. Keep the per-tab fallback.
          }
          resolve(true);
          // Keep this lock until the browser closes this document.
          return new Promise<void>(() => {});
        })
        .catch(() => resolve(true));
    });
    if (acquired) return;
  }
}
