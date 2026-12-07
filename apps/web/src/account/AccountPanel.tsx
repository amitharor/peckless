import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import styles from "./Account.module.css";
import { Modal } from "./Modal.js";
import {
  deleteAccount,
  fetchRuns,
  getState,
  refreshSession,
  resetProgress,
  settings,
  subscribe,
  write,
} from "./vault.js";

interface Passkey {
  readonly id: string;
  readonly name?: string | null;
  readonly createdAt?: string | Date | null;
}

type Providers = { google: boolean; github: boolean };

const STATUS_TEXT = {
  guest: "",
  syncing: "Syncing",
  synced: "Synced on all your devices",
  offline: "Offline. Changes are kept here and sent when you are back.",
} as const;

// The auth library is fetched only when it is first needed.
const loadClient = async () => (await import("./authClient.js")).authClient;

function deviceName(): string {
  const agent = navigator.userAgent;
  const device = /iPhone/.test(agent)
    ? "iPhone"
    : /iPad/.test(agent)
      ? "iPad"
      : /Android/.test(agent)
        ? "Android"
        : /Mac/.test(agent)
          ? "Mac"
          : /Windows/.test(agent)
            ? "Windows PC"
            : "This device";
  return `${device}, ${new Date().toLocaleDateString(undefined, { month: "short", year: "numeric" })}`;
}

export function AccountPanel({ onClose }: { onClose: () => void }) {
  const vault = useSyncExternalStore(subscribe, getState);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<Providers | null>(null);
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const account = vault.account;

  useEffect(() => {
    if (!open) return;
    if (!account) {
      fetch("/api/health")
        .then((response) => response.json())
        .then((body: { providers: Providers }) => setProviders(body.providers))
        .catch(() => setProviders({ google: false, github: false }));
      return;
    }
    loadClient()
      .then((client) => client.passkey.listUserPasskeys())
      .then((result) => setPasskeys((result.data as Passkey[] | null) ?? []))
      .catch(() => setPasskeys([]));
  }, [open, account]);

  const close = () => {
    setOpen(false);
    setError(null);
    onClose();
  };

  /** Runs one account action, showing a plain message if it fails. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const result = (await action()) as
        | { error?: { message?: string | undefined } | null }
        | undefined;
      if (result?.error) setError(result.error.message ?? "That did not work. Please try again.");
    } catch {
      setError("That did not work. Please try again.");
    }
    setBusy(false);
  };

  const withPasskey = () =>
    run(async () => {
      const client = await loadClient();
      const result = await client.signIn.passkey();
      await refreshSession();
      return result;
    });

  const withProvider = (provider: "google" | "github") =>
    run(async () => (await loadClient()).signIn.social({ provider, callbackURL: "/" }));

  const addPasskey = () =>
    run(async () => {
      const client = await loadClient();
      const result = await client.passkey.addPasskey({ name: deviceName() });
      const list = await client.passkey.listUserPasskeys();
      setPasskeys((list.data as Passkey[] | null) ?? []);
      return result;
    });

  const removePasskey = (id: string) =>
    run(async () => {
      const client = await loadClient();
      const result = await client.passkey.deletePasskey({ id });
      setPasskeys((current) => current?.filter((item) => item.id !== id) ?? null);
      return result;
    });

  const signOut = () =>
    run(async () => {
      const result = await (await loadClient()).signOut();
      await refreshSession();
      setPasskeys(null);
      return result;
    });

  const [confirming, setConfirming] = useState<"reset" | "delete" | null>(null);
  const keepAll = settings().keepAll;

  const download = () =>
    run(async () => {
      const runs = await fetchRuns();
      const file = new Blob(
        [JSON.stringify({ exportedAt: new Date().toISOString(), runs }, null, 2)],
        {
          type: "application/json",
        },
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "peckless_history.json";
      link.click();
      URL.revokeObjectURL(link.href);
      return undefined;
    });

  const confirm = () =>
    run(async () => {
      const done = confirming === "delete" ? await deleteAccount() : await resetProgress();
      setConfirming(null);
      if (confirming === "delete" && done) setPasskeys(null);
      return done ? undefined : { error: { message: "That did not work. Nothing was removed." } };
    });

  const noProvider = providers !== null && !providers.google && !providers.github;

  return (
    <>
      <button type="button" className={styles.trigger} onClick={() => setOpen(true)}>
        {account ? (
          <>
            <span
              className={vault.status === "offline" ? styles.dotOff : styles.dot}
              aria-hidden="true"
            />
            {account.name.split(" ")[0] || "Account"}
          </>
        ) : (
          "Sign in to save"
        )}
      </button>

      {open && (
        <Modal onClose={close} labelledBy="account-title">
          {account ? (
            <>
              <h2 id="account-title" className={styles.title}>
                {account.name}
              </h2>
              <p className={styles.soft}>{account.email}</p>
              <p className={styles.status} aria-live="polite">
                {STATUS_TEXT[vault.status]}
              </p>

              <h3 className={styles.subtitle}>Passkeys</h3>
              {passkeys?.length === 0 && (
                <p className={styles.soft}>
                  Add a passkey and signing in takes one touch: your fingerprint, face or device
                  PIN. No password exists for this account.
                </p>
              )}
              <ul className={styles.list}>
                {passkeys?.map((item) => (
                  <li key={item.id}>
                    <span>{item.name || "Passkey"}</span>
                    <button
                      type="button"
                      className={styles.link}
                      disabled={busy}
                      onClick={() => removePasskey(item.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className={styles.primary} disabled={busy} onClick={addPasskey}>
                Add a passkey for this device
              </button>

              <Assistants busy={busy} />

              <h3 className={styles.subtitle}>Your data</h3>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={keepAll}
                  onChange={(event) =>
                    write("settings", { ...settings(), keepAll: event.target.checked })
                  }
                />
                <span>
                  Keep my complete history
                  <small>
                    {keepAll
                      ? "Every finished run is kept until you reset."
                      : "Only your 200 most recent Flow results are kept."}
                  </small>
                </span>
              </label>
              <div className={styles.row}>
                <button type="button" className={styles.quiet} disabled={busy} onClick={download}>
                  Download my history
                </button>
                <button
                  type="button"
                  className={styles.quiet}
                  disabled={busy}
                  onClick={() => setConfirming("reset")}
                >
                  Reset progress
                </button>
                <button
                  type="button"
                  className={styles.danger}
                  disabled={busy}
                  onClick={() => setConfirming("delete")}
                >
                  Delete account
                </button>
              </div>
              {confirming && (
                <div className={styles.confirm} role="alertdialog" aria-label="Please confirm">
                  <p>
                    {confirming === "reset"
                      ? "This erases your progress and history on every device. Your account and passkeys stay. It can not be undone."
                      : "This deletes your account, passkeys, progress and history for good. It can not be undone."}
                  </p>
                  <div className={styles.row}>
                    <button
                      type="button"
                      className={styles.danger}
                      disabled={busy}
                      onClick={confirm}
                    >
                      {confirming === "reset" ? "Yes, reset everything" : "Yes, delete my account"}
                    </button>
                    <button
                      type="button"
                      className={styles.quiet}
                      onClick={() => setConfirming(null)}
                    >
                      Keep it
                    </button>
                  </div>
                </div>
              )}

              <button type="button" className={styles.quiet} disabled={busy} onClick={signOut}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <h2 id="account-title" className={styles.title}>
                Keep your progress
              </h2>
              <p className={styles.soft}>
                You can use all of Peckless without an account. Progress is then gone when you close
                the tab. Sign in and it is saved and kept in step on every device.
              </p>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={withPasskey}
              >
                Sign in with a passkey
              </button>

              <h3 className={styles.subtitle}>New here? Create your account with</h3>
              <div className={styles.row}>
                {providers?.google && (
                  <button
                    type="button"
                    className={styles.quiet}
                    disabled={busy}
                    onClick={() => withProvider("google")}
                  >
                    Google
                  </button>
                )}
                {providers?.github && (
                  <button
                    type="button"
                    className={styles.quiet}
                    disabled={busy}
                    onClick={() => withProvider("github")}
                  >
                    GitHub
                  </button>
                )}
              </div>
              {noProvider && (
                <p className={styles.soft}>
                  Account creation is not switched on yet. Check back soon.
                </p>
              )}
              <p className={styles.soft}>
                After that you add a passkey, and that is how you sign in from then on.
              </p>
            </>
          )}

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

interface Assistant {
  readonly clientId: string;
  readonly name: string;
}

/** AI assistants with read access over MCP, each one a click from gone. */
function Assistants({ busy }: { busy: boolean }) {
  const [list, setList] = useState<ReadonlyArray<Assistant> | null>(null);
  const load = useCallback(() => {
    fetch("/api/assistants")
      .then((response) => (response.ok ? response.json() : { assistants: [] }))
      .then((body: { assistants: Assistant[] }) => setList(body.assistants))
      .catch(() => setList([]));
  }, []);
  useEffect(load, [load]);
  const disconnect = async (clientId: string) => {
    await fetch(`/api/assistants/${encodeURIComponent(clientId)}`, { method: "DELETE" });
    load();
  };
  return (
    <>
      <h3 className={styles.subtitle}>AI assistants</h3>
      {list?.length === 0 ? (
        <p className={styles.soft}>
          Connect Claude or another assistant at <code>{window.location.origin}/api/mcp</code> to
          ask it about your typing. It can only read your practice.
        </p>
      ) : (
        <ul className={styles.list}>
          {list?.map((item) => (
            <li key={item.clientId}>
              <span>{item.name}</span>
              <button
                type="button"
                className={styles.link}
                disabled={busy}
                onClick={() => disconnect(item.clientId)}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
