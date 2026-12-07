import { useEffect, useState } from "react";
import { Mascot } from "../practice/Mascot.js";
import styles from "./Connect.module.css";

/**
 * Where an AI assistant asks to read a typist's practice over MCP. One page
 * serves both steps: sign in when needed, then approve or refuse. Nothing
 * here can grant more than read access to practice data.
 */

type Client = typeof import("./authClient.js").authClient;
const loadClient = () => import("./authClient.js").then((module) => module.authClient);

const SCOPE_WORDS: Record<string, string> = {
  "insights:read": "Read your stats, weak keys, key speeds and recent runs",
  profile: "See your name",
  offline_access: "Stay connected until you disconnect it",
};

type Step =
  | { name: "loading" }
  | { name: "signin"; providers: { google: boolean; github: boolean } }
  | { name: "consent"; clientName: string; scopes: string[] }
  | { name: "leaving" }
  | { name: "error"; message: string };

async function clientName(client: Client, id: string): Promise<string> {
  const result = await client.$fetch<{ client_name?: string }>("/oauth2/public-client", {
    query: { client_id: id },
  });
  return result.data?.client_name ?? "An AI assistant";
}

export function ConnectView() {
  const [step, setStep] = useState<Step>({ name: "loading" });
  const [busy, setBusy] = useState(false);
  // The request arrives in the address once; it is read when the page opens.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const clientId = query.get("client_id");
    if (!clientId || !query.get("sig")) {
      setStep({
        name: "error",
        message: "This link has nothing to connect. Start from your AI assistant.",
      });
      return;
    }
    void (async () => {
      const client = await loadClient();
      const session = await client.getSession();
      if (!session.data) {
        const health = (await fetch("/api/health").then((response) => response.json())) as {
          providers: { google: boolean; github: boolean };
        };
        setStep({ name: "signin", providers: health.providers });
        return;
      }
      // Shown in a fixed order, the most important first.
      const asked = new Set((query.get("scope") ?? "").split(" "));
      const scopes = Object.keys(SCOPE_WORDS).filter((scope) => asked.has(scope));
      setStep({ name: "consent", clientName: await clientName(client, clientId), scopes });
    })().catch(() =>
      setStep({ name: "error", message: "Peckless could not load this request. Try again." }),
    );
  }, []);

  // The auth client follows a redirect answer by itself; this only shows it.
  const follow = (data: unknown) => {
    const url = (data as { url?: string } | null)?.url;
    if (url) setStep({ name: "leaving" });
    return Boolean(url);
  };

  const act = async (work: (client: Client) => Promise<{ data: unknown; error: unknown }>) => {
    setBusy(true);
    try {
      const result = await work(await loadClient());
      if (result.error || !follow(result.data)) {
        // A passkey sign in continues on this page once the session exists.
        if (!result.error) window.location.reload();
        else
          setStep({ name: "error", message: "That did not work. Try again from your assistant." });
      }
    } catch {
      setStep({ name: "error", message: "That did not work. Try again from your assistant." });
    }
    setBusy(false);
  };

  return (
    <main className={styles.page}>
      <a className={styles.brand} href="/">
        <Mascot className={styles.mascot} />
        <span>peckless</span>
      </a>
      <section className={styles.card} aria-live="polite">
        {step.name === "loading" && <p className={styles.lead}>One moment.</p>}
        {step.name === "leaving" && <p className={styles.lead}>Taking you back.</p>}
        {step.name === "error" && (
          <>
            <h1 className={styles.title}>Nothing to connect</h1>
            <p className={styles.lead}>{step.message}</p>
            <a className={styles.secondary} href="/">
              Go to Peckless
            </a>
          </>
        )}
        {step.name === "signin" && (
          <>
            <h1 className={styles.title}>Sign in to connect</h1>
            <p className={styles.lead}>
              An AI assistant wants to read your typing practice. Sign in first, then you choose.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => act((client) => client.signIn.passkey())}
              >
                Use a passkey
              </button>
              {(["github", "google"] as const)
                .filter((provider) => step.providers[provider])
                .map((provider) => (
                  <button
                    key={provider}
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() =>
                      act((client) =>
                        client.signIn.social({ provider, callbackURL: window.location.href }),
                      )
                    }
                  >
                    Continue with {provider === "github" ? "GitHub" : "Google"}
                  </button>
                ))}
            </div>
          </>
        )}
        {step.name === "consent" && (
          <>
            <h1 className={styles.title}>Connect {step.clientName}?</h1>
            <p className={styles.lead}>It will be able to:</p>
            <ul className={styles.scopes}>
              {step.scopes.map((scope) => (
                <li key={scope}>{SCOPE_WORDS[scope]}</li>
              ))}
            </ul>
            <p className={styles.note}>
              It can not type, change or delete anything. You can disconnect it from your account at
              any time.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => act((client) => client.oauth2.consent({ accept: true }))}
              >
                Allow read access
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => act((client) => client.oauth2.consent({ accept: false }))}
              >
                Do not allow
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
