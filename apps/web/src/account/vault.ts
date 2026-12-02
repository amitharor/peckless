/**
 * The vault: where practice data lives while the app runs.
 *
 * A guest's data stays in memory and is gone when the tab closes. A signed
 * in typist's data is cached on the device for an instant start, sent to
 * the server after every change and refreshed whenever the app comes back
 * into view, so every device shows the same progress without a sync button.
 */
export type Kind = "skills" | "history" | "learn";
const KINDS: ReadonlyArray<Kind> = ["skills", "history", "learn"];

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
const LEGACY: Readonly<Record<Kind, string>> = {
  skills: "peckless.skills.v1",
  history: "peckless.history.v1",
  learn: "peckless.learn.v2",
};
const MAX_HISTORY = 200;
const PULL_GAP_MS = 5000;

const docs = new Map<Kind, Doc>();
const listeners = new Set<() => void>();
let state: VaultState = { account: null, status: "guest", revision: 0, ready: false };
let lastPull = 0;
let pushing = false;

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

function cache(kind: Kind): void {
  const doc = docs.get(kind);
  if (!state.account || !doc) return;
  try {
    window.localStorage.setItem(cacheKey(state.account.id, kind), JSON.stringify(doc));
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

/** Combines two copies that changed on different devices. Exported for tests. */
export function merge(kind: Kind, server: unknown, local: unknown): unknown {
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
  const a = server as { placed?: string[]; checked?: boolean };
  const b = local as { placed?: string[]; checked?: boolean };
  return {
    placed: [...new Set([...(a.placed ?? []), ...(b.placed ?? [])])],
    checked: Boolean(a.checked || b.checked),
  };
}

async function push(): Promise<void> {
  if (pushing || !state.account) return;
  pushing = true;
  update({ status: "syncing" });
  let failed = false;
  try {
    for (const kind of KINDS) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const doc = docs.get(kind);
        if (!doc?.dirty) break;
        const sent = doc.data;
        const response = await fetch(`/api/data/${kind}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data: sent, baseVersion: doc.version }),
        });
        if (response.ok) {
          const { version } = (await response.json()) as { version: number };
          // A change made while this request was in flight stays dirty.
          const now = docs.get(kind);
          docs.set(kind, { data: now?.data ?? sent, version, dirty: now?.data !== sent });
          cache(kind);
        } else if (response.status === 409) {
          const { current } = (await response.json()) as {
            current?: { data: unknown; version: number };
          };
          const local = docs.get(kind)?.data;
          docs.set(kind, {
            data: merge(kind, current?.data, local),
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
    }
  } catch {
    failed = true;
  }
  pushing = false;
  if (state.account) update({ status: failed ? "offline" : "synced" });
}

/** Fetches the server copy and folds in anything not yet sent. */
export async function pull(force = false): Promise<void> {
  if (!state.account || (!force && Date.now() - lastPull < PULL_GAP_MS)) return;
  lastPull = Date.now();
  try {
    const response = await fetch("/api/data");
    if (response.status === 401) return signedOut();
    if (!response.ok) throw new Error("pull failed");
    const server = (await response.json()) as Partial<
      Record<Kind, { data: unknown; version: number }>
    >;
    let changed = false;
    for (const kind of KINDS) {
      const remote = server[kind];
      const local = docs.get(kind);
      if (local?.dirty) {
        docs.set(kind, {
          data: merge(kind, remote?.data, local.data),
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
    if (state.account && state.status !== "offline") update({ status: "synced" });
  } catch {
    update({ status: "offline" });
  }
}

function signedOut(): void {
  if (state.account) {
    for (const kind of KINDS) {
      try {
        window.localStorage.removeItem(cacheKey(state.account.id, kind));
      } catch {
        // Nothing to clean up.
      }
    }
  }
  docs.clear();
  update({ account: null, status: "guest", revision: state.revision + 1 });
}

function signedIn(account: Account): void {
  for (const kind of KINDS) {
    const cached = readStored<Doc>(cacheKey(account.id, kind));
    const guest = docs.get(kind);
    // Practice done before signing in, in this visit or in an older
    // release, is kept: it is merged into the account on the first pull.
    const carried = guest?.data ?? readStored<unknown>(LEGACY[kind]);
    if (cached) {
      docs.set(
        kind,
        carried ? { ...cached, data: merge(kind, cached.data, carried), dirty: true } : cached,
      );
    } else if (carried) {
      docs.set(kind, { data: carried, version: 0, dirty: true });
    }
    try {
      window.localStorage.removeItem(LEGACY[kind]);
    } catch {
      // Left in place; it is ignored from now on.
    }
  }
  update({ account, status: "syncing", revision: state.revision + 1 });
  void pull(true);
}

/** Checks who is signed in. Safe to call again after any sign in or out. */
export async function refreshSession(): Promise<void> {
  try {
    const response = await fetch("/api/auth/get-session");
    const body = response.ok ? ((await response.json()) as { user?: Account } | null) : null;
    const user = body?.user;
    if (user && user.id !== state.account?.id) {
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
    if (document.visibilityState === "visible") void pull();
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("focus", wake);
  window.addEventListener("online", () => void pull(true));
}
