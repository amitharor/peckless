import {
  lazy,
  type PointerEvent,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AccountPanel } from "../account/AccountPanel.js";
import { getState, subscribe } from "../account/vault.js";
import { Mascot } from "../practice/Mascot.js";
import { type Mode, PracticeView } from "../practice/PracticeView.js";
import type { PhoneTab } from "../stats/StatsPage.js";
import { useHardwareKeyboard } from "./keyboard.js";
import { useDisplayLayout } from "./layout.js";
import styles from "./PhoneApp.module.css";
import { useScrollChrome } from "./scroll.js";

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
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The tab bar shrinks on a scroll down only where it floats at the bottom.
  const chrome = useScrollChrome(
    titleRef,
    layout.bars === "bottom" || layout.bars === "float",
    place.tab,
  );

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
        {/* The scroll edge effects: content fades and blurs as it passes
            under the glass, so the controls stay readable over it. */}
        <div className={styles.edgeTop} data-on={chrome.scrolled || undefined} aria-hidden="true" />
        <div className={styles.edgeBottom} aria-hidden="true" />

        {/* The glass layer: the toolbar (a compact title once the large one
            scrolls away, then Settings and the account grouped on one piece
            of glass) and the tab bar (layout.ts decides where they float). */}
        <header className={styles.toolbar}>
          <p className={styles.inlineTitle} data-on={chrome.titled || undefined} aria-hidden="true">
            {title}
          </p>
          {/* biome-ignore lint/a11y/useSemanticElements: a toolbar group of buttons, not a form's fieldset */}
          <div className={styles.group} role="group" aria-label="Settings and account">
            <button
              type="button"
              className={styles.glassButton}
              aria-label="Settings"
              title="Settings"
              onClick={() => go({ ...place, sheet: "settings" })}
            >
              <SettingsIcon />
            </button>
            <AccountPanel
              onClose={() => {}}
              onAccount={() => go({ ...place, sheet: "account" })}
              compact
            />
          </div>
        </header>
        <nav
          className={styles.tabs}
          aria-label="Sections"
          data-minimized={chrome.minimized || undefined}
        >
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={styles.tab}
              aria-current={place.tab === item.id ? "page" : undefined}
              aria-label={item.title}
              title={item.title}
              onClick={() =>
                chrome.minimized && place.tab === item.id
                  ? chrome.expand()
                  : go({ tab: item.id, sheet: null })
              }
            >
              <TabIcon tab={item.id} />
              <span aria-hidden="true">{item.title}</span>
            </button>
          ))}
        </nav>

        <main className={styles.content}>
          <div className={styles.heading}>
            {place.tab === "today" && (
              <p className={styles.date}>
                <Mascot className={styles.mascot} />
                {today}
              </p>
            )}
            <h1 ref={titleRef} className={styles.title}>
              {title}
            </h1>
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
          // Settings opens on its large title; Account opens on its card.
          ownTitle={place.sheet === "settings"}
          onClose={() => go({ ...place, sheet: null })}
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

/**
 * A sheet at its large detent: rounded, raised over the dimmed page, with a
 * grabber to swipe it away and the standard Close symbol on the leading
 * edge of its glass toolbar. Changes apply as they are made, so there is no
 * Done to confirm.
 */
function SheetView({
  title,
  ownTitle,
  onClose,
  children,
}: {
  title: string;
  /** The page inside shows its own large title. */
  ownTitle: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; at: number } | null>(null);
  const [scroll, setScroll] = useState(0);
  // One listener for the sheet's life, reading the latest onClose: a key
  // press that also proves the keyboard re-renders the app mid event, and a
  // listener swapped then would miss that very Escape.
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") latestClose.current();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  // Swipe down on the grabber or the toolbar to dismiss.
  const move = (event: PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    const down = Math.max(0, event.clientY - drag.current.y);
    sheet.current.style.transform = down ? `translateY(${down}px)` : "";
  };
  const release = (event: PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    const down = event.clientY - drag.current.y;
    const fast = down / Math.max(1, event.timeStamp - drag.current.at) > 0.6;
    drag.current = null;
    sheet.current.style.transition = "";
    if (down > 120 || (fast && down > 30)) onClose();
    else sheet.current.style.transform = "";
  };
  const handlers = {
    onPointerDown: (event: PointerEvent) => {
      if ((event.target as HTMLElement).closest("button") || !sheet.current) return;
      drag.current = { y: event.clientY, at: event.timeStamp };
      sheet.current.style.transition = "none";
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    },
    onPointerMove: move,
    onPointerUp: release,
    onPointerCancel: release,
  };

  return (
    <>
      <button
        type="button"
        className={styles.scrim}
        aria-label={`Close ${title}`}
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={sheet}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onScroll={(event) => setScroll(event.currentTarget.scrollTop)}
      >
        <header
          className={styles.sheetBar}
          data-scrolled={scroll > 4 || undefined}
          data-titled={!ownTitle || scroll > 56 || undefined}
          {...handlers}
        >
          <span className={styles.grabber} aria-hidden="true" />
          <button
            type="button"
            className={styles.glassButton}
            data-solo=""
            aria-label="Close"
            title="Close"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
          <h2 id="sheet-title" className={styles.sheetTitle}>
            {title}
          </h2>
        </header>
        <div className={styles.sheetBody}>{children}</div>
      </div>
    </>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d="M6.5 6.5l11 11M17.5 6.5l-11 11"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A gear, the familiar mark for Settings: eight teeth and a hole. */
const GEAR = (() => {
  const points: string[] = [];
  for (let tooth = 0; tooth < 8; tooth += 1) {
    for (const [angle, radius] of [
      [-13, 7.6],
      [-8, 10],
      [8, 10],
      [13, 7.6],
    ] as const) {
      const a = ((tooth * 45 + angle) * Math.PI) / 180;
      points.push(
        `${(12 + radius * Math.cos(a)).toFixed(2)} ${(12 + radius * Math.sin(a)).toFixed(2)}`,
      );
    }
  }
  return `M${points.join("L")}ZM12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8Z`;
})();

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path d={GEAR} fill="currentColor" fillRule="evenodd" strokeLinejoin="round" />
    </svg>
  );
}

/** Filled symbols, as a tab bar prefers. */
function TabIcon({ tab }: { tab: PhoneTab }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className={styles.tabIcon}>
      {tab === "today" && (
        <>
          <path d="M5.5 18a6.5 6.5 0 0 1 13 0Z" fill="currentColor" />
          <path
            d="M2.5 20.5h19M12 4.5v2.2M4.6 8.6l1.6 1.6M19.4 8.6l-1.6 1.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      {tab === "progress" && (
        <>
          <rect x="3.5" y="13" width="4.4" height="8" rx="1.6" fill="currentColor" />
          <rect x="9.8" y="8.5" width="4.4" height="12.5" rx="1.6" fill="currentColor" />
          <rect x="16.1" y="3.5" width="4.4" height="17.5" rx="1.6" fill="currentColor" />
        </>
      )}
      {tab === "weak" && (
        <path
          d="M7 4.5h10A3.5 3.5 0 0 1 20.5 8v8a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 16V8A3.5 3.5 0 0 1 7 4.5ZM12 9.4a2.6 2.6 0 1 0 0 5.2a2.6 2.6 0 1 0 0-5.2Z"
          fill="currentColor"
          fillRule="evenodd"
        />
      )}
      {tab === "runs" && (
        <>
          <circle cx="5" cy="6.5" r="1.9" fill="currentColor" />
          <circle cx="5" cy="12" r="1.9" fill="currentColor" />
          <circle cx="5" cy="17.5" r="1.9" fill="currentColor" />
          <path
            d="M9.5 6.5h11M9.5 12h11M9.5 17.5h11"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
