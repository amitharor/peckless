import { type BeforeSendEvent, inject } from "@vercel/analytics";

/**
 * Vercel Web Analytics: page views, nothing typed. What is sent is in
 * docs/accounts_and_sync.md, under "Page views".
 *
 * - Only the page's path is sent. Query strings and fragments are removed
 *   first, so OAuth parameters on /connect never leave the browser.
 * - A browser that asks not to be tracked (Global Privacy Control or Do Not
 *   Track) sends nothing.
 */

type Signals = { doNotTrack?: string | null; globalPrivacyControl?: boolean };

export const optedOut = (signals: Signals): boolean =>
  signals.globalPrivacyControl === true || signals.doNotTrack === "1";

export function pageView(event: BeforeSendEvent, signals: Signals): BeforeSendEvent | null {
  if (optedOut(signals)) return null;
  const url = new URL(event.url);
  url.search = "";
  url.hash = "";
  return { ...event, url: url.toString() };
}

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Starts counting page views on the deployed site; never locally or in tests. */
export function startAnalytics(): void {
  if (!import.meta.env.PROD || LOCAL.has(window.location.hostname)) return;
  inject({
    mode: "production",
    beforeSend: (event) => pageView(event, navigator as Signals),
  });
}
