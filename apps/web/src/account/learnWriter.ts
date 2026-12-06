// Reuse a persistent writer slot across visits, but never let concurrent tabs
// increment the same writer. The fallback favors correctness over compactness.
let writer = "";
let slot = "";
let lease: Promise<void> | undefined;

export function learnWriter(): string {
  writer ||= crypto.randomUUID();
  return writer;
}

/** Claims this tab's persistent slot. Call before treating anyone as signed in. */
export function prepareLearnWriter(): Promise<void> {
  lease ??= chooseWriter();
  return lease.then(() => {
    if (slot) writer = slot;
  });
}

/**
 * Practice done while signed out starts a ledger of its own, so it must not
 * reuse the account's writer: joining takes the larger count per writer and
 * would read the smaller guest count as a resend, not as new progress.
 */
export function detachLearnWriter(): void {
  writer = crypto.randomUUID();
}

async function chooseWriter(): Promise<void> {
  if (!navigator.locks) return;
  for (let index = 0; index < 32; index++) {
    const key = `peckless.learn.writer.${index}`;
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
            slot = id;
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
