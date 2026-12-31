import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./Account.module.css";
import { loadClient } from "./client.js";
import { Modal } from "./Modal.js";
import { getState, refreshSession, subscribe } from "./vault.js";

type Providers = { google: boolean; github: boolean };

/**
 * The account button in the header. Signed in, it opens the Account page;
 * a guest gets the sign in panel instead.
 */
export function AccountPanel({
  onClose,
  onAccount,
  current = false,
  compact = false,
}: {
  onClose: () => void;
  onAccount: () => void;
  current?: boolean;
  /** A round symbol or monogram, for the phone app's glass toolbar (phone/PhoneApp.tsx). */
  compact?: boolean;
}) {
  const vault = useSyncExternalStore(subscribe, getState);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<Providers | null>(null);
  const account = vault.account;

  useEffect(() => {
    if (!open || account) return;
    fetch("/api/health")
      .then((response) => response.json())
      .then((body: { providers: Providers }) => setProviders(body.providers))
      .catch(() => setProviders({ google: false, github: false }));
  }, [open, account]);

  // Signing in from the panel closes it.
  useEffect(() => {
    if (account) setOpen(false);
  }, [account]);

  const close = () => {
    setOpen(false);
    setError(null);
    onClose();
  };

  /** Runs one sign in action, showing a plain message if it fails. */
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

  const noProvider = providers !== null && !providers.google && !providers.github;

  return (
    <>
      <button
        type="button"
        className={
          compact
            ? styles.avatar
            : current
              ? `${styles.trigger} ${styles.triggerOn}`
              : styles.trigger
        }
        aria-current={current ? "page" : undefined}
        aria-label={compact ? (account ? `Account, ${account.name}` : "Sign in") : undefined}
        title={compact ? (account ? account.name : "Sign in") : undefined}
        onClick={() => (account ? onAccount() : setOpen(true))}
      >
        {compact ? (
          account ? (
            <>
              <span className={styles.monogram}>
                {(account.name.trim()[0] ?? "A").toUpperCase()}
              </span>
              <span
                className={vault.status === "offline" ? styles.dotOff : styles.dot}
                aria-hidden="true"
              />
            </>
          ) : (
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
              {/* A filled person in a circle, the familiar mark for an account. */}
              <path
                d="M12 1.5a10.5 10.5 0 1 0 0 21a10.5 10.5 0 1 0 0-21ZM12 6.2a3.6 3.6 0 1 1 0 7.2a3.6 3.6 0 1 1 0-7.2ZM5.6 18.4a7.6 5.4 0 0 1 12.8 0a8.6 8.6 0 0 1-12.8 0Z"
                fill="currentColor"
                fillRule="evenodd"
              />
            </svg>
          )
        ) : account ? (
          <>
            <span
              className={vault.status === "offline" ? styles.dotOff : styles.dot}
              aria-hidden="true"
            />
            {account.name.split(" ")[0] || "Account"}
          </>
        ) : (
          <span>
            Sign in<span className={styles.long}> to save</span>
          </span>
        )}
      </button>

      {open && !account && (
        <Modal onClose={close} labelledBy="account-title">
          <h2 id="account-title" className={styles.title}>
            Keep your progress
          </h2>
          <p className={styles.soft}>
            You can use all of Peckless without an account. Progress is then gone when you close the
            tab. Sign in and it is saved and kept in step on every device.
          </p>
          <button type="button" className={styles.primary} disabled={busy} onClick={withPasskey}>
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
            <p className={styles.soft}>Account creation is not switched on yet. Check back soon.</p>
          )}
          <p className={styles.soft}>
            After that you add a passkey, and that is how you sign in from then on.
          </p>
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
