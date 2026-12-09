import { standing } from "@peckless/core";
import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { loadLearn } from "../practice/learn.js";
import { prefs } from "../settings/prefs.js";
import styles from "./AccountPage.module.css";
import { deviceName, loadClient } from "./client.js";
import {
  deleteAccount,
  fetchRuns,
  getState,
  type Run,
  refreshSession,
  resetProgress,
  settings,
  subscribe,
  write,
} from "./vault.js";

/**
 * The account as a page: who you are on a card, then how you get in, who
 * can read your practice, and what happens to your data, each written out.
 */

interface Passkey {
  readonly id: string;
  readonly name?: string | null;
  readonly createdAt?: string | Date | null;
}

interface Linked {
  readonly providerId: string;
}

interface Assistant {
  readonly clientId: string;
  readonly name: string;
  readonly connectedAt?: string;
}

const PROVIDER_NAMES: Record<string, string> = { github: "GitHub", google: "Google" };
const DAY_MS = 86_400_000;
const DAYS_SHOWN = 16;

const shortDate = (value: string | Date | null | undefined) =>
  value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : null;

function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M17 6l3 3M15 8l2 2" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function Block({
  index,
  id,
  title,
  lead,
  children,
}: {
  index: number;
  id: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.block} aria-labelledby={`${id}-title`}>
      <div className={styles.blockHead}>
        <span className={styles.number}>0{index}</span>
        <h2 id={`${id}-title`} className={styles.blockTitle}>
          {title}
        </h2>
        <span className={styles.blockLead}>{lead}</span>
      </div>
      {children}
    </section>
  );
}

function Tile({
  icon,
  title,
  detail,
  action,
  dashed = false,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  action?: ReactNode;
  dashed?: boolean;
}) {
  return (
    <div className={dashed ? styles.tileAdd : styles.tile}>
      <span className={styles.icon}>{icon}</span>
      <div>
        <div className={styles.tileTitle}>{title}</div>
        <div className={styles.tileDetail}>{detail}</div>
      </div>
      {action}
    </div>
  );
}

export function AccountPage() {
  const vault = useSyncExternalStore(subscribe, getState);
  const account = vault.account;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [linked, setLinked] = useState<Linked[]>([]);
  const [assistants, setAssistants] = useState<Assistant[] | null>(null);
  const [runs, setRuns] = useState<ReadonlyArray<Run> | null>(null);
  const [confirming, setConfirming] = useState<"reset" | "delete" | null>(null);
  const [copied, setCopied] = useState(false);
  const keepAll = settings().keepAll;
  const shareModel = settings().shareModel;

  const loadAssistants = useCallback(() => {
    fetch("/api/assistants")
      .then((response) => (response.ok ? response.json() : { assistants: [] }))
      .then((body: { assistants: Assistant[] }) => setAssistants(body.assistants))
      .catch(() => setAssistants([]));
  }, []);

  useEffect(() => {
    if (!account) return;
    loadClient()
      .then(async (client) => {
        const [keys, accounts] = await Promise.all([
          client.passkey.listUserPasskeys(),
          client.$fetch<Linked[]>("/list-accounts"),
        ]);
        setPasskeys((keys.data as Passkey[] | null) ?? []);
        setLinked((accounts.data ?? []).filter((item) => item.providerId in PROVIDER_NAMES));
      })
      .catch(() => setPasskeys([]));
    loadAssistants();
    fetchRuns()
      .then(setRuns)
      .catch(() => setRuns([]));
  }, [account, loadAssistants]);

  if (!account) return null;

  /** Runs one account action, showing a plain message if it fails. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const result = (await action()) as { error?: { message?: string } | null } | undefined;
      if (result?.error) setError(result.error.message ?? "That did not work. Please try again.");
    } catch {
      setError("That did not work. Please try again.");
    }
    setBusy(false);
  };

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
      const result = await (await loadClient()).passkey.deletePasskey({ id });
      setPasskeys((current) => current?.filter((item) => item.id !== id) ?? null);
      return result;
    });

  const disconnect = (clientId: string) =>
    run(async () => {
      await fetch(`/api/assistants/${encodeURIComponent(clientId)}`, { method: "DELETE" });
      loadAssistants();
    });

  const signOut = () =>
    run(async () => {
      const result = await (await loadClient()).signOut();
      await refreshSession();
      return result;
    });

  const download = () =>
    run(async () => {
      const all = await fetchRuns();
      const file = new Blob(
        [JSON.stringify({ exportedAt: new Date().toISOString(), runs: all }, null, 2)],
        {
          type: "application/json",
        },
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "peckless_history.json";
      link.click();
      URL.revokeObjectURL(link.href);
    });

  const confirm = () =>
    run(async () => {
      const done = confirming === "delete" ? await deleteAccount() : await resetProgress();
      setConfirming(null);
      return done ? undefined : { error: { message: "That did not work. Nothing was removed." } };
    });

  const address = `${window.location.origin}/api/mcp`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  // The card: totals and the last few days, from every run on record.
  const all = runs ?? [];
  const minutes = Math.round(
    all.reduce((sum, item) => sum + ((item.summary as { elapsedMs?: number }).elapsedMs ?? 0), 0) /
      60_000,
  );
  const best = Math.round(
    Math.max(
      0,
      ...all
        .filter((item) => item.mode === "flow")
        .map((item) => item.summary as { wpm?: number; comparable?: boolean })
        .filter((summary) => summary.comparable !== false)
        .map((summary) => summary.wpm ?? 0),
    ),
  );
  const course = loadLearn().touch;
  const learnTarget = prefs().learnWpm;
  const learnedKeys = course.keys.filter(
    (key) => standing(key, course.stats[key], learnTarget).learned,
  ).length;
  const today = Math.floor(Date.now() / DAY_MS);
  const perDay = new Map<number, number>();
  for (const item of all) {
    const day = Math.floor(new Date(item.finishedAt).getTime() / DAY_MS);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const days = Array.from(
    { length: DAYS_SHOWN },
    (_, index) => perDay.get(today - DAYS_SHOWN + 1 + index) ?? 0,
  );
  const activeDays = days.filter(Boolean).length;
  const statusText =
    vault.status === "offline"
      ? "Offline. Changes wait here."
      : vault.status === "syncing"
        ? "Syncing"
        : "Synced on every device";

  return (
    <div className={styles.page}>
      <aside className={styles.card} aria-label="You">
        <span className={styles.avatar} aria-hidden="true">
          {(account.name.trim()[0] ?? "P").toUpperCase()}
        </span>
        <div>
          <div className={styles.name}>{account.name}</div>
          <div className={styles.email}>{account.email}</div>
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>runs</dt>
            <dd>{runs ? all.length : "…"}</dd>
          </div>
          <div>
            <dt>typing</dt>
            <dd>{minutes} min</dd>
          </div>
          <div>
            <dt>keys learned</dt>
            <dd>{learnedKeys} of 26</dd>
          </div>
          <div>
            <dt>best wpm</dt>
            <dd>{best || "none yet"}</dd>
          </div>
        </dl>
        <div>
          <div
            className={styles.days}
            role="img"
            aria-label={`Practiced on ${activeDays} of the last ${DAYS_SHOWN} days`}
          >
            {days.map((count, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: one fixed slot per day
                key={index}
                data-level={count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : 3}
              />
            ))}
          </div>
          <div className={styles.cardNote}>
            {activeDays} of the last {DAYS_SHOWN} days
          </div>
        </div>
        <div className={styles.synced}>
          <span
            className={vault.status === "offline" ? styles.dotOff : styles.dot}
            aria-hidden="true"
          />
          {statusText}
        </div>
        <button type="button" className={styles.signOut} disabled={busy} onClick={signOut}>
          Sign out
        </button>
      </aside>

      <div className={styles.main}>
        <h1 className={styles.title}>Account</h1>
        <p className={styles.subtitle}>
          How you get in, who can read your practice, and what happens to your data.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <Block index={1} id="ways" title="Ways in" lead="No passwords, ever.">
          <div className={styles.tiles}>
            {passkeys?.map((item) => (
              <Tile
                key={item.id}
                icon={<KeyIcon />}
                title={item.name || "Passkey"}
                detail={`Passkey${shortDate(item.createdAt) ? `, added ${shortDate(item.createdAt)}` : ""}`}
                action={
                  <button
                    type="button"
                    className={styles.link}
                    disabled={busy}
                    onClick={() => removePasskey(item.id)}
                  >
                    Remove
                  </button>
                }
              />
            ))}
            {linked.map((item) => (
              <Tile
                key={item.providerId}
                icon={<LinkIcon />}
                title={PROVIDER_NAMES[item.providerId] ?? item.providerId}
                detail="Linked, for recovery"
              />
            ))}
            <Tile
              dashed
              icon={<PlusIcon />}
              title="This device"
              detail="One touch to sign in next time"
              action={
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy}
                  onClick={addPasskey}
                >
                  Add a passkey
                </button>
              }
            />
          </div>
        </Block>

        <Block index={2} id="assistants" title="Assistants" lead="Read only. You approve each one.">
          <div className={styles.pair}>
            {assistants?.map((item) => (
              <Tile
                key={item.clientId}
                icon={<SparkIcon />}
                title={item.name}
                detail={`Reads your stats, weak keys and runs${shortDate(item.connectedAt) ? `. Connected ${shortDate(item.connectedAt)}` : ""}.`}
                action={
                  <button
                    type="button"
                    className={styles.link}
                    disabled={busy}
                    onClick={() => disconnect(item.clientId)}
                  >
                    Disconnect
                  </button>
                }
              />
            ))}
            <div className={styles.tileAdd}>
              <div className={styles.tileTitle}>
                {assistants?.length ? "Connect another" : "Connect an assistant"}
              </div>
              <div className={styles.tileDetail}>
                Add this address as a connector in Claude or another assistant. You approve it here,
                and it can only read.
              </div>
              <div className={styles.address}>
                <code>{address.replace(/^https?:\/\//, "")}</code>
                <button type="button" className={styles.copy} onClick={copy}>
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          </div>
        </Block>

        <Block index={3} id="data" title="Your data" lead="Plain choices, plain consequences.">
          <div className={styles.rows}>
            <div className={styles.row}>
              <div className={styles.rowText}>
                <div className={styles.tileTitle}>Keep everything</div>
                <div className={styles.tileDetail}>
                  {keepAll
                    ? "Every finished run stays until you start over."
                    : "Only your 200 most recent Flow results are kept."}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={keepAll}
                aria-label="Keep everything"
                className={styles.switch}
                onClick={() => write("settings", { ...settings(), keepAll: !keepAll })}
              >
                <span />
              </button>
            </div>
            <div className={styles.row}>
              <div className={styles.rowText}>
                <div className={styles.tileTitle}>Help new typists start faster</div>
                <div className={styles.tileDetail}>
                  {shareModel
                    ? "Your typing model's 32 weights are averaged with other typists' so a new typist's model starts from typists in general. Only the average of at least five typists is ever shared; never your runs or text."
                    : "Off. Turn on to add your typing model's weights to the average new typists start from. Only the average of at least five typists is ever shared."}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={shareModel}
                aria-label="Help new typists start faster"
                className={styles.switch}
                onClick={() => write("settings", { ...settings(), shareModel: !shareModel })}
              >
                <span />
              </button>
            </div>
            <div className={styles.row}>
              <div className={styles.rowText}>
                <div className={styles.tileTitle}>Take it with you</div>
                <div className={styles.tileDetail}>
                  {runs ? `All ${all.length} runs` : "Every run"} and their details, as JSON. Yours
                  to keep or move.
                </div>
              </div>
              <button type="button" className={styles.quiet} disabled={busy} onClick={download}>
                Download
              </button>
            </div>
          </div>

          <div className={styles.danger}>
            {confirming ? (
              <div className={styles.row} role="alertdialog" aria-label="Please confirm">
                <div className={styles.rowText}>
                  <div className={styles.dangerTitle}>
                    {confirming === "reset" ? "Erase all progress?" : "Delete your account?"}
                  </div>
                  <div className={styles.tileDetail}>
                    {confirming === "reset"
                      ? "Progress and history go on every device. Your account and passkeys stay. This can not be undone."
                      : "Your account, passkeys, progress and history go for good. This can not be undone."}
                  </div>
                </div>
                <div className={styles.confirmActions}>
                  <button
                    type="button"
                    className={styles.quiet}
                    onClick={() => setConfirming(null)}
                  >
                    Keep it
                  </button>
                  <button
                    type="button"
                    className={styles.destroy}
                    disabled={busy}
                    onClick={confirm}
                  >
                    {confirming === "reset" ? "Yes, erase it" : "Yes, delete it"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className={styles.row}>
                  <div className={styles.rowText}>
                    <div className={styles.dangerTitle}>Start over</div>
                    <div className={styles.tileDetail}>
                      Erases progress and history everywhere. Your account and passkeys stay.
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.destroyQuiet}
                    disabled={busy}
                    onClick={() => setConfirming("reset")}
                  >
                    Reset progress
                  </button>
                </div>
                <div className={styles.row}>
                  <div className={styles.rowText}>
                    <div className={styles.dangerTitle}>Close account</div>
                    <div className={styles.tileDetail}>
                      Deletes your account and everything in it. This can not be undone.
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.destroyQuiet}
                    disabled={busy}
                    onClick={() => setConfirming("delete")}
                  >
                    Delete account
                  </button>
                </div>
              </>
            )}
          </div>
        </Block>
      </div>
    </div>
  );
}
