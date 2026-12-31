import { lazy, type ReactNode, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { AccountPanel } from "../account/AccountPanel.js";
import { getState, subscribe } from "../account/vault.js";
import { Mascot } from "../practice/Mascot.js";
import { type Mode, PracticeView } from "../practice/PracticeView.js";
import type { PhoneTab } from "../stats/StatsPage.js";
import { useHardwareKeyboard } from "./keyboard.js";
import { useDisplayLayout } from "./layout.js";
import styles from "./PhoneApp.module.css";

const StatsPage = lazy(() =>
  import("../stats/StatsPage.js").then((module) => ({ default: module.StatsPage })),
);
const SettingsPage = lazy(() =>
  import("../settings/SettingsPage.js").then((module) => ({ default: module.SettingsPage })),
);
const AccountPage = lazy(() =>
  import("../account/AccountPage.js").then((module) => ({ default: module.AccountPage })),
);

/**
 * Peckless on a touch screen. A phone is where you look at your typing, not
 * where you do it: four tabs of what your runs say, and typing that opens only
 * once a key press has proved a hardware keyboard is connected (keyboard.ts).
 */

type Sheet = "settings" | "account";

const TABS: ReadonlyArray<{ id: PhoneTab; path: string; title: string }> = [
  { id: "today", path: "/", title: "Today" },
  { id: "progress", path: "/progress", title: "Progress" },
  { id: "weak", path: "/weak-spots", title: "Weak spots" },
  { id: "runs", path: "/runs", title: "Runs" },
];

const MODES: ReadonlyArray<{ id: Mode; name: string; what: string }> = [
  { id: "flow", name: "Flow", what: "A timed run" },
  { id: "drill", name: "Drill", what: "Your weak keys" },
  { id: "learn", name: "Learn", what: "Next lesson" },
  { id: "code", name: "Code", what: "Real code" },
];

interface Place {
  readonly tab: PhoneTab;
  readonly sheet: Sheet | null;
}

function placeFromPath(): Place {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/settings") return { tab: "today", sheet: "settings" };
  if (path === "/account") return { tab: "today", sheet: "account" };
  // The desktop's pages land on the nearest tab.
  if (path === "/stats" || path === "/history") return { tab: "progress", sheet: null };
  const tab = TABS.find((item) => item.path === path)?.id ?? "today";
  return { tab, sheet: null };
}

function pathOf(place: Place): string {
  if (place.sheet) return `/${place.sheet}`;
  return TABS.find((item) => item.id === place.tab)?.path ?? "/";
}

export function PhoneApp() {
  const [place, setPlace] = useState<Place>(placeFromPath);
  const [session, setSession] = useState<{
    mode: Mode;
    words?: ReadonlyArray<string>;
  } | null>(null);
  const keyboard = useHardwareKeyboard();
  const layout = useDisplayLayout();
  const vault = useSyncExternalStore(subscribe, getState);

  useEffect(() => {
    const back = () => setPlace(placeFromPath());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const go = (next: Place) => {
    const path = pathOf(next);
    if (window.location.pathname !== path) window.history.pushState(null, "", path);
    setPlace(next);
    window.scrollTo({ top: 0 });
  };
  const open = (mode: Mode, words?: ReadonlyArray<string>) =>
    setSession(words ? { mode, words } : { mode });

  const title = TABS.find((item) => item.id === place.tab)?.title ?? "Today";
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <>
      <div className={styles.app} inert={session !== null || place.sheet !== null}>
        {/* The bars: along the top and bottom of a tall screen, one rail on
            the trailing edge of a short or sideways one (layout.ts). */}
        <div className={styles.chrome}>
          <header className={styles.bar}>
            <span className={styles.brand}>
              <Mascot className={styles.mascot} />
              <span className={styles.wordmark}>peckless</span>
            </span>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Settings"
              title="Settings"
              onClick={() => go({ ...place, sheet: "settings" })}
            >
              <SettingsIcon />
            </button>
            <AccountPanel
              onClose={() => {}}
              onAccount={() => go({ ...place, sheet: "account" })}
              compact={layout.bars !== "bottom"}
            />
          </header>
          <nav className={styles.tabs} aria-label="Sections">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={styles.tab}
                aria-current={place.tab === item.id ? "page" : undefined}
                aria-label={item.title}
                title={item.title}
                onClick={() => go({ tab: item.id, sheet: null })}
              >
                <TabIcon tab={item.id} />
                <span aria-hidden="true">{item.title}</span>
              </button>
            ))}
          </nav>
        </div>

        <main className={styles.content}>
          <div className={styles.heading}>
            {place.tab === "today" && <p className={styles.date}>{today}</p>}
            <h1 className={styles.title}>{title}</h1>
          </div>
          <Suspense fallback={<p className={styles.loading}>Loading…</p>}>
            <StatsPage
              key={place.tab}
              tab={place.tab}
              lead={
                place.tab === "today" ? (
                  <KeyboardCard
                    ready={keyboard}
                    onStart={open}
                    active={session === null && place.sheet === null}
                  />
                ) : undefined
              }
              {...(keyboard ? { onPractice: (words) => open("drill", words) } : {})}
            />
          </Suspense>
        </main>
      </div>

      {place.sheet && (
        <SheetView
          title={place.sheet === "settings" ? "Settings" : "Account"}
          onDone={() => go({ ...place, sheet: null })}
        >
          <Suspense fallback={<p className={styles.loading}>Loading…</p>}>
            {place.sheet === "settings" ? (
              <SettingsPage saved={vault.account !== null} />
            ) : vault.account ? (
              <AccountPage />
            ) : (
              <p className={styles.sheetNote}>
                Sign in with the button at the top of the screen to keep your runs and settings on
                every device.
              </p>
            )}
          </Suspense>
        </SheetView>
      )}

      {session && (
        <div className={styles.session} role="dialog" aria-modal="true" aria-label="Typing">
          <PracticeView
            session={{ ...session, onClose: () => setSession(null) }}
            key={`${session.mode}${session.words?.join(" ") ?? ""}`}
          />
        </div>
      )}
    </>
  );
}

/** The one dark panel on Today: what it takes to type, then the way in. */
function KeyboardCard({
  ready,
  active,
  onStart,
}: {
  ready: boolean;
  /** Only while nothing covers Today does Enter start a run. */
  active: boolean;
  onStart: (mode: Mode) => void;
}) {
  const [chosen, setChosen] = useState<Mode>("flow");
  useEffect(() => {
    if (!ready || !active) return;
    const enter = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Enter" || target?.closest("button, input, select, textarea")) return;
      event.preventDefault();
      onStart(chosen);
    };
    window.addEventListener("keydown", enter);
    return () => window.removeEventListener("keydown", enter);
  }, [ready, active, chosen, onStart]);

  if (!ready) {
    return (
      <section className={styles.dock} aria-labelledby="keyboard-title" data-ready="false">
        <KeyRow />
        <h2 id="keyboard-title" className={styles.dockTitle}>
          Connect a keyboard
        </h2>
        <p className={styles.dockText}>
          Pair a keyboard, then press any key. Peckless learns only from real keys, never from
          thumbs on glass.
        </p>
        <p className={styles.waiting} role="status">
          <i aria-hidden="true" />
          Waiting for a key press
        </p>
      </section>
    );
  }
  const mode = MODES.find((item) => item.id === chosen) ?? MODES[0];
  return (
    <section className={styles.dock} aria-labelledby="keyboard-title" data-ready="true">
      <p className={styles.found} role="status">
        <i aria-hidden="true" />
        Keyboard connected
      </p>
      <h2 id="keyboard-title" className={styles.dockTitle}>
        What will you type?
      </h2>
      <div className={styles.modes} role="radiogroup" aria-label="Mode">
        {MODES.map((item) => (
          // biome-ignore lint/a11y/useSemanticElements: a grid of tiles reads better than native radios
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={chosen === item.id}
            className={styles.modeTile}
            onClick={() => setChosen(item.id)}
          >
            <strong>{item.name}</strong>
            <span>{item.what}</span>
          </button>
        ))}
      </div>
      <button type="button" className={styles.start} onClick={() => onStart(chosen)}>
        Start {mode?.name}
        <kbd>Enter</kbd>
      </button>
    </section>
  );
}

/** The home row as keycaps, the bumps on F and J, and a caret waiting. */
function KeyRow() {
  return (
    <div className={styles.keyRow} aria-hidden="true">
      {["a", "s", "d", "f", "g", "h", "j", "k", "l"].map((key) => (
        <span
          key={key}
          className={styles.keycap}
          data-bump={key === "f" || key === "j" || undefined}
        >
          {key}
        </span>
      ))}
    </div>
  );
}

function SheetView({
  title,
  onDone,
  children,
}: {
  title: string;
  onDone: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDone();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onDone]);
  return (
    <>
      <button
        type="button"
        className={styles.scrim}
        aria-label={`Close ${title}`}
        onClick={onDone}
      />
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.sheetBar}>
          <button type="button" className={styles.done} onClick={onDone}>
            Done
          </button>
        </header>
        <div className={styles.sheetBody}>{children}</div>
      </div>
    </>
  );
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        d="M4 7h9M17 7h3M4 17h3M11 17h9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="15" cy="7" r="2.4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="9" cy="17" r="2.4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function TabIcon({ tab }: { tab: PhoneTab }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className={styles.tabIcon}>
      {tab === "today" && (
        <>
          <path d="M3 18h18" {...common} />
          <path d="M6.5 18a5.5 5.5 0 0 1 11 0" {...common} />
          <path d="M12 6.5V9M5.2 9.6l1.6 1.6M18.8 9.6l-1.6 1.6" {...common} />
        </>
      )}
      {tab === "progress" && <path d="M3 19 9 12l4 3.5L21 6M15.5 6H21v5.5" {...common} />}
      {tab === "weak" && (
        <>
          <rect x="3.5" y="5" width="17" height="14" rx="3.5" {...common} />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </>
      )}
      {tab === "runs" && <path d="M4 7h16M4 12h11M4 17h14" {...common} />}
    </svg>
  );
}
