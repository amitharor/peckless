import type { SealedLiveQuery } from "@neon/realtime/client";

/**
 * Live push between devices. The server seals a query over this typist's
 * document versions; this module watches it and reports every change.
 * Everything here is optional: if any step fails, sync on focus still works.
 */
export interface VersionRow {
  readonly kind: string;
  readonly version: number;
}

type Sealed = SealedLiveQuery<VersionRow>;
const RENEW_EARLY_MS = 10_000;
const RETRY_MS = 5_000;

async function fetchSealed(): Promise<{ url: string; sealed: Sealed } | null> {
  const response = await fetch("/api/live", { method: "POST" });
  if (!response.ok) return null;
  return ((await response.json()) as { live: { url: string; sealed: Sealed } | null }).live;
}

/** Starts watching. Returns a function that stops it. */
export async function startLive(
  onVersions: (rows: ReadonlyArray<VersionRow>) => void,
): Promise<() => void> {
  const first = await fetchSealed();
  if (!first) return () => {};
  const { createRealtimeClient } = await import("@neon/realtime/client");
  const client = createRealtimeClient({ url: first.url });
  const subscription = client.subscribe(first.sealed);
  subscription.onChange((snapshot) => {
    if (snapshot.status === "live" && snapshot.data) onVersions(snapshot.data);
  });

  let timer: number | undefined;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    subscription.unsubscribe();
    client.close();
  };
  // A sealed query lives for about a minute, so it is renewed before it ends.
  const schedule = (delay: number) => {
    if (!stopped) timer = window.setTimeout(renew, Math.max(0, delay));
  };
  const renew = async () => {
    try {
      const next = await fetchSealed();
      if (!next) return stop();
      schedule(next.sealed.expiresAt - Date.now() - RENEW_EARLY_MS);
      subscription.renew(next.sealed).catch(stop);
    } catch {
      schedule(RETRY_MS);
    }
  };
  schedule(first.sealed.expiresAt - Date.now() - RENEW_EARLY_MS);
  return stop;
}
