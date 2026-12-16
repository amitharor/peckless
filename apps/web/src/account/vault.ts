import { readModel } from "@peckless/core";
import { type Counted, mergeLearnCounters } from "./learnCounters.js";
import { detachLearnWriter, learnWriter, prepareLearnWriter } from "./learnWriter.js";

/**
 * The vault: where practice data lives while the app runs.
 *
 * A guest's data stays in memory and is gone when the tab closes. A signed
 * in typist's data is cached on the device for an instant start, sent to
 * the server after every change and refreshed whenever the app comes back
 * into view, so every device shows the same progress without a sync button.
 */
export type Kind = "skills" | "history" | "learn" | "settings" | "model";
const KINDS: ReadonlyArray<Kind> = ["skills", "history", "learn", "settings", "model"];

export interface Account {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export type SyncStatus = "guest" | "syncing" | "synced" | "offline";

interface Doc {
  data: unknown;
  /** Server version this copy is based on; 0 when the server has none. */
  version: number;
  /** True while a local change has not reached the server. */
  dirty: boolean;
}

export interface VaultState {
  readonly account: Account | null;
  readonly status: SyncStatus;
  /** Rises whenever data arrives from somewhere other than this tab. */
  readonly revision: number;
  /** False until the first session check has finished. */
  readonly ready: boolean;
}

/** Data written by releases that stored everything on the device. */
const LEGACY: Readonly<Partial<Record<Kind, string>>> = {
  skills: "peckless.skills.v1",
  history: "peckless.history.v1",
  learn: "peckless.learn.v2",
};
const MAX_HISTORY = 200;
const PULL_GAP_MS = 5000;

const docs = new Map<Kind, Doc>();
const listeners = new Set<() => void>();
let state: VaultState = { account: null, status: "guest", revision: 0, ready: false };
let requests = new AbortController();
let sessionCheck = 0;
let lastPull = 0;
let pushing = false;
/** Set when a change arrives during a push, so nothing waits for the next one. */
let pushAgain = false;
/** A failed send tries again on its own, waiting longer each time, up to a minute. */
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 2000;

function update(patch: Partial<VaultState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getState = (): VaultState => state;

const cacheKey = (userId: string, kind: Kind) => `peckless.cache.${userId}.${kind}`;

const writerCachePrefix = (userId: string) => `${cacheKey(userId, "learn")}.writer.`;
const writerCacheKey = (userId: string) => writerCachePrefix(userId) + learnWriter();

function cache(kind: Kind): void {
  const doc = docs.get(kind);
  if (!state.account || !doc) return;
  try {
    const key =
      kind === "learn" ? writerCacheKey(state.account.id) : cacheKey(state.account.id, kind);
    window.localStorage.setItem(key, JSON.stringify(doc));
  } catch {
    // The server copy is still the source of truth.
  }
}

function readStored<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function read<T>(kind: Kind): T | null {
  return (docs.get(kind)?.data as T | undefined) ?? null;
}

/** Stores new data. Returns whether it will outlive this tab. */
export function write(kind: Kind, data: unknown): boolean {
  docs.set(kind, { data, version: docs.get(kind)?.version ?? 0, dirty: true });
  if (!state.account) return false;
  cache(kind);
  void push();
  return true;
}

type Stat = { lastAt: number };
type Skills = { keys: Record<string, Stat>; pairs: Record<string, Stat>; sessions: number };

function newest(a: Record<string, Stat> = {}, b: Record<string, Stat> = {}): Record<string, Stat> {
  const out = { ...a };
  for (const [id, stat] of Object.entries(b)) {
    const other = out[id];
    if (!other || stat.lastAt > other.lastAt) out[id] = stat;
  }
  return out;
}

function modelKeys(value: unknown): number {
  const checked = readModel(value);
  if (checked) return checked.model.score.keys;
  // Other model versions can sync through this client without losing their data.
  const doc = value as { version?: unknown; score?: { keys?: unknown } } | null;
  if (typeof doc?.version !== "number" || !Number.isSafeInteger(doc.version) || doc.version < 1) {
    return 0;
  }
  const keys = doc.score?.keys;
  return typeof keys === "number" && Number.isSafeInteger(keys) && keys >= 0 ? keys : 0;
}

/** Combines two copies that changed on different devices. Exported for tests. */
export function merge(
  kind: Kind,
  server: unknown,
  local: unknown,
  authoritativeLegacy = false,
): unknown {
  if (server === null || server === undefined) return local;
  if (local === null || local === undefined) return server;
  if (kind === "skills") {
    const a = server as Skills;
    const b = local as Skills;
    return {
      ...a,
      keys: newest(a.keys, b.keys),
      pairs: newest(a.pairs, b.pairs),
      sessions: Math.max(a.sessions ?? 0, b.sessions ?? 0),
    };
  }
  if (kind === "history") {
    const seen = new Map<string, { finishedAt: string }>();
    for (const entry of [
      ...(server as { finishedAt: string }[]),
      ...(local as { finishedAt: string }[]),
    ]) {
      seen.set(entry.finishedAt, entry);
    }
    return [...seen.values()]
      .sort((x, y) => y.finishedAt.localeCompare(x.finishedAt))
      .slice(0, MAX_HISTORY);
  }
  // Settings are a choice, not evidence: the copy just changed here wins.
  if (kind === "settings") return local;
  // A model can not be averaged with another: keep the one that has learned more.
  if (kind === "model") {
    return modelKeys(local) >= modelKeys(server) ? local : server;
  }
  type Learn = Counted & {
    placed?: string[];
    checked?: boolean;
    stars?: Record<string, number>;
    days?: string[];
    badges?: string[];
    results?: Record<string, { wpm: number; accuracy: number }>;
    gameBest?: number;
    touch?: { lessons?: number };
    handsShown?: boolean;
  };
  const a = server as Learn;
  const b = local as Learn;
  const union = (x: string[] = [], y: string[] = []) => [...new Set([...x, ...y])];
  // Progress only ever grows: the best stars, every day and every badge.
  const stars: Record<string, number> = { ...a.stars };
  for (const [lesson, value] of Object.entries(b.stars ?? {})) {
    stars[lesson] = Math.max(stars[lesson] ?? 0, value);
  }
  return {
    placed: union(a.placed, b.placed),
    checked: Boolean(a.checked || b.checked),
    stars,
    days: union(a.days, b.days).sort().slice(-400),
    badges: union(a.badges, b.badges),
    ...mergeLearnCounters(a, b, authoritativeLegacy),
    results: { ...a.results, ...b.results },
    gameBest: Math.max(a.gameBest ?? 0, b.gameBest ?? 0),
    // A course can't be added up across devices: keep the one further along.
    ...(a.touch || b.touch
      ? { touch: (b.touch?.lessons ?? -1) >= (a.touch?.lessons ?? -1) ? b.touch : a.touch }
      : {}),
    ...(a.handsShown || b.handsShown ? { handsShown: true } : {}),
  };
}

export interface Settings {
  /** Keep every finished run on the server, not only recent Flow results. */
  readonly keepAll: boolean;
  /** The color theme, so it follows the typist to every device. */
  readonly theme: "system" | "light" | "dark";
  /** The speed every key is trained toward, or null to follow the typist. */
  readonly targetWpm: number | null;
  /** When the finger guide shows in Flow, Code and Drill; null when never chosen. */
  readonly guide: "always" | "miss" | "never" | null;
  /** The lesson metronome; null when never chosen. */
  readonly beat: boolean | null;
  /** Flow and Code run length in seconds; null when never chosen. */
  readonly flowSeconds: number | null;
  /** Typing choices (see settings/prefs.ts), each checked when read. */
  readonly typing: Readonly<Record<string, unknown>>;
  /**
   * Whether this typist's model weights may be averaged into the prior that
   * new typists start from. Off unless chosen. See api/_lib/prior.ts.
   */
  readonly shareModel: boolean;
}

export function settings(): Settings {
  const stored = read<Partial<Settings>>("settings");
  const theme = stored?.theme === "light" || stored?.theme === "dark" ? stored.theme : "system";
  const targetWpm =
    typeof stored?.targetWpm === "number" && stored.targetWpm > 0 ? stored.targetWpm : null;
  const guide =
    stored?.guide === "always" || stored?.guide === "miss" || stored?.guide === "never"
      ? stored.guide
      : null;
  const beat = typeof stored?.beat === "boolean" ? stored.beat : null;
  return {
    keepAll: stored?.keepAll !== false,
    theme,
    targetWpm,
    guide,
    beat,
    flowSeconds: typeof stored?.flowSeconds === "number" ? stored.flowSeconds : null,
    typing:
      stored?.typing && typeof stored.typing === "object" && !Array.isArray(stored.typing)
        ? stored.typing
        : {},
    shareModel: stored?.shareModel === true,
  };
}

/** Whether the account has stored a theme choice at all. */
export function storedTheme(): Settings["theme"] | null {
  return read<Partial<Settings>>("settings")?.theme ?? null;
}

export interface Run {
  readonly finishedAt: string;
  readonly mode: string;
  readonly summary: unknown;
}

const outboxKey = (userId: string) => `peckless.outbox.${userId}`;

/** Every run finished in this visit, newest last. A guest's whole history. */
const visitRuns: Run[] = [];
export const runsThisVisit = (): ReadonlyArray<Run> => visitRuns;

/** Adds a finished run to the complete history; it is sent with the next sync. */
export function recordRun(run: Run): void {
  visitRuns.push(run);
  if (!state.account || !settings().keepAll) return;
  const key = outboxKey(state.account.id);
  try {
    const waiting = readStored<Run[]>(key) ?? [];
    window.localStorage.setItem(key, JSON.stringify([...waiting, run].slice(-200)));
  } catch {
    // Without storage the run is simply not kept.
  }
  void push();
}

async function accountRequest(signal: AbortSignal, path: string, init: RequestInit = {}) {
  signal.throwIfAborted();
  if (!state.account) throw new Error("sign in required");
  const headers = new Headers(init.headers);
  headers.set("x-peckless-account", state.account.id);
  const response = await fetch(path, { ...init, headers, signal });
  signal.throwIfAborted();
  if (response.status === 412) {
    void refreshSession();
    throw new Error("account changed");
  }
  return response;
}

async function sendRuns(userId: string, signal: AbortSignal): Promise<void> {
  const key = outboxKey(userId);
  const waiting = readStored<Run[]>(key) ?? [];
  if (waiting.length === 0) return;
  // Up to 50 runs, kept well under the server's 256 kB limit now that a run
  // carries its speed second by second.
  const batch: Run[] = [];
  let bytes = 0;
  for (const run of waiting.slice(0, 50)) {
    const size = JSON.stringify(run).length;
    if (batch.length > 0 && bytes + size > 200_000) break;
    batch.push(run);
    bytes += size;
  }
  const response = await accountRequest(signal, "/api/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ runs: batch }),
  });
  if (!response.ok) throw new Error("runs not sent");
  signal.throwIfAborted();
  const left = (readStored<Run[]>(key) ?? []).slice(batch.length);
  window.localStorage.setItem(key, JSON.stringify(left));
}

/** Every run kept for this account, oldest first. */
export async function fetchRuns(): Promise<Run[]> {
  const { signal } = requests;
  const response = await accountRequest(signal, "/api/runs");
  if (!response.ok) throw new Error("history unavailable");
  const { runs } = (await response.json()) as { runs: Run[] };
  signal.throwIfAborted();
  return runs;
}

/**
 * A key for something kept only on this device, for the signed in account
 * or the guest. Forgotten with the account's other device data.
 */
export const deviceKey = (name: string): string =>
  `peckless.${name}.${state.account?.id ?? "guest"}`;
const DEVICE_ONLY = ["recent.v1"] as const;

function forgetDevice(userId: string): void {
  for (const key of [
    ...KINDS.map((kind) => cacheKey(userId, kind)),
    ...learnCaches(userId),
    outboxKey(userId),
    ...DEVICE_ONLY.map((name) => `peckless.${name}.${userId}`),
  ]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing to clean up.
    }
  }
}

function learnCaches(userId: string): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) =>
      key.startsWith(writerCachePrefix(userId)),
    );
  } catch {
    return [];
  }
}

/** Erases progress and history everywhere; the account and passkeys stay. */
export async function resetProgress(): Promise<boolean> {
  if (!state.account) return false;
  const { signal } = requests;
  const response = await accountRequest(signal, "/api/data", { method: "DELETE" });
  if (signal.aborted || !response.ok) return false;
  const kept = docs.get("settings");
  forgetDevice(state.account.id);
  docs.clear();
  if (kept) docs.set("settings", kept);
  cache("settings");
  update({ revision: state.revision + 1 });
  return true;
}

/** Deletes the account and everything stored for it. */
export async function deleteAccount(): Promise<boolean> {
  if (!state.account) return false;
  const { signal } = requests;
  const response = await accountRequest(signal, "/api/account", { method: "DELETE" });
  if (signal.aborted || !response.ok) return false;
  signedOut();
  return true;
}

async function push(): Promise<void> {
  if (!state.account) return;
  if (pushing) {
    pushAgain = true;
    return;
  }
  const { signal } = requests;
  pushing = true;
  pushAgain = false;
  update({ status: "syncing" });
  let failed = false;
  try {
    await sendRuns(state.account.id, signal);
    if (signal.aborted) return;
    for (const kind of KINDS) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const doc = docs.get(kind);
        if (!doc?.dirty) break;
        const sent = doc.data;
        const response = await accountRequest(signal, `/api/data/${kind}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            data: sent,
            baseVersion: doc.version,
            ...(kind === "learn" ? { learnFormat: 1 } : {}),
          }),
        });
        if (response.ok) {
          const { version } = (await response.json()) as { version: number };
          if (signal.aborted) return;
          // A change made while this request was in flight stays dirty.
          const now = docs.get(kind);
          if (kind === "learn" && now && now.version > version) continue;
          docs.set(kind, { data: now?.data ?? sent, version, dirty: now?.data !== sent });
          cache(kind);
        } else if (response.status === 409) {
          const { current } = (await response.json()) as {
            current?: { data: unknown; version: number };
          };
          if (signal.aborted) return;
          const local = docs.get(kind);
          if (kind === "learn" && current && local && local.version > current.version) continue;
          docs.set(kind, {
            data: merge(kind, current?.data, local?.data, true),
            version: current?.version ?? 0,
            dirty: true,
          });
          cache(kind);
          update({ revision: state.revision + 1 });
        } else {
          failed = true;
          break;
        }
      }
      if (kind === "learn" && docs.get(kind)?.dirty && !pushAgain) failed = true;
    }
  } catch {
    failed = true;
  }
  if (signal.aborted) return;
  pushing = false;
  if (pushAgain && !failed) return push();
  clearTimeout(retryTimer);
  if (failed && state.account) {
    // Something changed while this send failed, or it failed on its own:
    // either way the outbox would otherwise wait for the next visit.
    retryTimer = setTimeout(() => void push(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 60_000);
  } else retryDelay = 2000;
  if (state.account) update({ status: failed ? "offline" : "synced" });
}

/** Fetches the server copy and folds in anything not yet sent. */
export async function pull(force = false): Promise<void> {
  if (!state.account || (!force && Date.now() - lastPull < PULL_GAP_MS)) return;
  const { signal } = requests;
  lastPull = Date.now();
  try {
    const response = await accountRequest(signal, "/api/data");
    if (signal.aborted) return;
    if (response.status === 401) return signedOut();
    if (!response.ok) throw new Error("pull failed");
    const server = (await response.json()) as Partial<
      Record<Kind, { data: unknown; version: number }>
    >;
    if (signal.aborted) return;
    let changed = false;
    for (const kind of KINDS) {
      const remote = server[kind];
      const local = docs.get(kind);
      if (kind === "learn" && local && remote && remote.version < local.version) continue;
      if (local?.dirty) {
        docs.set(kind, {
          data: merge(kind, remote?.data, local.data, true),
          version: remote?.version ?? 0,
          dirty: true,
        });
        changed = true;
      } else if (remote && remote.version !== local?.version) {
        docs.set(kind, { data: remote.data, version: remote.version, dirty: false });
        changed = true;
      }
      cache(kind);
    }
    if (changed) update({ revision: state.revision + 1 });
    await push();
    if (!signal.aborted && state.account && state.status !== "offline")
      update({ status: "synced" });
  } catch {
    if (!signal.aborted) update({ status: "offline" });
  }
}

let stopLive: (() => void) | undefined;
let liveStarting = false;

/** Watches for changes made on other devices while this one is in view. */
function watch(on: boolean): void {
  if (!on || !state.account) {
    stopLive?.();
    stopLive = undefined;
    return;
  }
  if (stopLive || liveStarting) return;
  const { signal } = requests;
  liveStarting = true;
  import("./live.js")
    .then(({ startLive }) =>
      startLive((rows) => {
        if (signal.aborted) return;
        const behind = rows.some((row) => docs.get(row.kind as Kind)?.version !== row.version);
        if (behind && !pushing) void pull(true);
      }),
    )
    .then((stop) => {
      // The typist may have left or signed out while this was starting.
      if (!signal.aborted && state.account && document.visibilityState === "visible")
        stopLive = stop;
      else stop();
    })
    .catch(() => {
      // No live push: sync on focus still keeps devices in step.
    })
    .finally(() => {
      if (!signal.aborted) liveStarting = false;
    });
}

function stopAccountSync(): void {
  requests.abort();
  requests = new AbortController();
  clearTimeout(retryTimer);
  retryDelay = 2000;
  lastPull = 0;
  pushing = false;
  pushAgain = false;
  liveStarting = false;
  watch(false);
}

function signedOut(): void {
  sessionCheck++;
  stopAccountSync();
  if (state.account) forgetDevice(state.account.id);
  docs.clear();
  detachLearnWriter();
  update({ account: null, status: "guest", revision: state.revision + 1 });
}

function signedIn(account: Account): void {
  const guestSession = state.account === null;
  if (!guestSession) {
    stopAccountSync();
    for (const kind of KINDS) if (docs.get(kind)?.dirty) cache(kind);
    docs.clear();
  }
  for (const kind of KINDS) {
    let cached = readStored<Doc>(
      kind === "learn" ? writerCacheKey(account.id) : cacheKey(account.id, kind),
    );
    if (kind === "learn") {
      // Before the first pull, recover unsent copies from closed writer slots.
      // An idempotent join is safe even if another tab is still sending them.
      const keys = [cacheKey(account.id, kind), ...learnCaches(account.id)];
      for (const key of keys) {
        if (key === writerCacheKey(account.id)) continue;
        const other = readStored<Doc>(key);
        if (!other) continue;
        if (!cached) {
          cached = other;
        } else if (other.dirty) {
          cached = {
            data: merge(kind, cached.data, other.data),
            version: Math.max(cached.version, other.version),
            dirty: true,
          };
        } else if (!cached.dirty && other.version > cached.version) {
          cached = other;
        }
      }
    }
    const guest = docs.get(kind);
    // Practice done before signing in, in this visit or in an older
    // release, is kept: it is merged into the account on the first pull.
    const legacy = guestSession ? LEGACY[kind] : undefined;
    const carried = guest?.data ?? (legacy ? readStored<unknown>(legacy) : null);
    if (cached) {
      docs.set(
        kind,
        carried ? { ...cached, data: merge(kind, cached.data, carried), dirty: true } : cached,
      );
    } else if (carried) {
      docs.set(kind, { data: carried, version: 0, dirty: true });
    }
    try {
      if (legacy) window.localStorage.removeItem(legacy);
    } catch {
      // Left in place; it is ignored from now on.
    }
  }
  update({ account, status: "syncing", revision: state.revision + 1 });
  void pull(true);
  watch(document.visibilityState === "visible");
}

/** Checks who is signed in. Safe to call again after any sign in or out. */
export async function refreshSession(): Promise<void> {
  const check = ++sessionCheck;
  try {
    const response = await fetch("/api/auth/get-session");
    if (!response.ok && response.status !== 401) throw new Error("session check failed");
    const body = response.ok ? ((await response.json()) as { user?: Account } | null) : null;
    if (check !== sessionCheck) return;
    const user = body?.user;
    if (user && user.id !== state.account?.id) {
      await prepareLearnWriter();
      if (check === sessionCheck && user.id !== state.account?.id)
        signedIn({ id: user.id, name: user.name, email: user.email });
    } else if (!user && state.account) {
      signedOut();
    }
  } catch {
    // Offline or no API: carry on as a guest.
  }
  if (!state.ready) update({ ready: true });
}

let started = false;
export function start(): void {
  if (started) return;
  started = true;
  void refreshSession();
  const wake = () => {
    const visible = document.visibilityState === "visible";
    if (visible) void pull();
    watch(visible);
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("focus", wake);
  window.addEventListener("online", () => void pull(true));
}
