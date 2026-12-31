import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Mascot } from "../practice/Mascot.js";
import styles from "./Film.module.css";
import { TAKE } from "./take.js";
import {
  bezier,
  CARDS,
  type Card,
  cardAt,
  chipAt,
  clamp,
  countUp,
  END,
  END_CARD,
  focusAt,
  lerp,
  panelAt,
  ringAt,
  typedAt,
} from "./timeline.js";

/**
 * The film page: half a minute of the real app on a demo account, told so
 * the page itself is the film. The footage has no frame and no words in it;
 * the cards, numbers and captions are the page's own text, drawn from the
 * video's clock. The last card becomes the page, with the header back and a
 * way to start typing.
 */

const rise = bezier(0.2, 0.9, 0.25, 1.2);
const pop = bezier(0.2, 0.9, 0.25, 1.35);
const liftCurve = bezier(0.7, 0, 0.25, 1);
const slide = bezier(0.2, 0.9, 0.2, 1);
const sunCurve = bezier(0.2, 0.9, 0.2, 1.1);
const soft = bezier(0.3, 0.8, 0.2, 1);

const format = (x: number, digits: number) =>
  x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Words that rise in one after another, each on its own delay in ms. */
function Words({ text, delays, accent }: { text: string; delays: number[]; accent?: number }) {
  return text.split(" ").map((word, i) => (
    <span key={`${word}${delays[i]}`}>
      {i > 0 && " "}
      <span
        className={i === accent ? `${styles.word} ${styles.yolk}` : styles.word}
        data-d={delays[i]}
      >
        {word}
      </span>
    </span>
  ));
}

const step = (start: number, gap: number, n: number) =>
  Array.from({ length: n }, (_, i) => start + i * gap);

function Line({
  size,
  children,
  as = "h2",
}: {
  size: number;
  children: React.ReactNode;
  as?: "h2" | "p";
}) {
  const Tag = as;
  return (
    <Tag className={styles.line} style={{ "--fs": size } as CSSProperties}>
      {children}
    </Tag>
  );
}

/** Moves every rising word in el to where it is `since` seconds after its card arrived. */
function riseWords(el: Element, since: number) {
  for (const w of el.querySelectorAll<HTMLElement>(`.${styles.word}`)) {
    const p = clamp((since - Number(w.dataset.d ?? 0) / 1000) / 0.44);
    const e = rise(p);
    w.style.opacity = String(clamp(p * 2.2));
    w.style.transform = `translateY(${lerp(0.55, 0, e)}em) rotate(${lerp(3, 0, e)}deg)`;
  }
}

function popIn(el: HTMLElement | null, since: number, delay = 0) {
  if (!el) return;
  const p = clamp((since - delay) / 0.38);
  el.style.opacity = String(clamp(p * 2));
  el.style.transform = `scale(${lerp(0.55, 1, pop(p))})`;
}

type Layout = {
  W: number;
  H: number;
  s: number;
  x: number;
  y: number;
  portrait: boolean;
};

export function FilmPage({ onFlow }: { onFlow: () => void }) {
  const heroRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [watched, setWatched] = useState(false);
  // With reduced motion the page opens on its last card and nothing plays on
  // its own, so the film is only fetched if the visitor asks for it.
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const playRef = useRef<() => void>(() => {});
  const skipRef = useRef<() => void>(() => {});

  useEffect(() => {
    const hero = heroRef.current;
    const video = videoRef.current;
    if (!hero || !video) return;
    const part = <T extends HTMLElement = HTMLElement>(name: string) =>
      hero.querySelector<T>(`[data-part="${name}"]`);
    const cards = new Map<Card, HTMLElement>();
    for (const c of CARDS) {
      const el = part(`card-${c.card}`);
      if (el) cards.set(c.card, el);
    }
    const panel = part("panel");
    const chip = part("chip");
    const ring = part("ring");
    const dots = part("dots");
    const frame = part("frame");
    const root = document.documentElement;
    root.dataset.film = "playing";
    // The browser bar takes the page's colour while the film plays.
    const tint = document.createElement("meta");
    tint.name = "theme-color";
    document.head.appendChild(tint);

    let L: Layout = { W: 0, H: 0, s: 1, x: 0, y: 0, portrait: false };
    let last = 0;
    let state = "";

    const place = (x: number) => {
      L.x = x;
      for (const el of [video, frame]) {
        if (el) el.style.transform = `translate(${x}px, ${L.y}px) scale(${L.s})`;
      }
      if (dots) dots.style.backgroundPosition = `${x}px ${L.y}px`;
    };

    const layout = () => {
      const W = hero.clientWidth;
      const H = hero.clientHeight;
      const portrait = W / H < 1;
      hero.classList.toggle(styles.portrait ?? "", portrait);
      let s: number;
      let x: number;
      let y: number;
      if (portrait) {
        s = W / 660;
        x = W / 2 - focusAt(last) * s;
        y = Math.round(Math.max(H * 0.3 - 360 * s, 8));
      } else {
        // Fill the screen, never cropping more than 8% off any side.
        s = Math.min(Math.max(W / 1280, H / 720), W / (1280 * 0.84), H / (720 * 0.84));
        x = (W - 1280 * s) / 2;
        y = (H - 720 * s) / 2;
      }
      L = { W, H, s, x, y, portrait };
      place(x);
      if (dots) {
        dots.style.setProperty("--s", String(s));
        dots.style.backgroundSize = `${28 * s}px ${28 * s}px`;
      }
      const left = portrait ? 0 : Math.max(0, x);
      const right = portrait ? W : Math.min(W, x + 1280 * s);
      const bottom = Math.min(H, y + 720 * s);
      const u = portrait ? s : (right - left) / 1280;
      hero.style.setProperty("--u", String(u));
      hero.style.setProperty(
        "--c",
        String(portrait ? Math.min((W / 1280) * 1.6, H / 720) : Math.min(W / 1280, H / 720)),
      );
      if (panel) {
        const pl = right - (right - left) * 0.44;
        Object.assign(
          panel.style,
          portrait
            ? {
                left: "0px",
                width: `${W}px`,
                top: `${Math.round(bottom + 18)}px`,
                height: `${Math.round(H - bottom - 18)}px`,
              }
            : { left: `${pl}px`, width: `${W - pl}px`, top: "0px", height: `${H}px` },
        );
      }
      if (chip) {
        Object.assign(
          chip.style,
          portrait
            ? { left: "16px", top: `${Math.round(bottom + 18)}px`, bottom: "auto" }
            : { left: `${left + 40 * u}px`, top: "auto", bottom: `${H - bottom + 58 * u}px` },
        );
      }
      draw(last);
    };

    const draw = (t: number) => {
      last = t;
      if (L.portrait) {
        const nx = L.W / 2 - focusAt(t) * L.s;
        if (nx !== L.x) place(nx);
      }
      let dark = false;
      for (const c of CARDS) {
        const el = cards.get(c.card);
        if (!el) continue;
        const { shown, lifted } = cardAt(t, c);
        el.style.visibility = shown ? "visible" : "hidden";
        if (!shown) continue;
        const up = liftCurve(lifted);
        el.style.transform = up ? `translateY(${-101 * up}%)` : "";
        if (c.card !== "end" && up < 0.5) dark = true;
        riseWords(el, t - c.on);
      }
      if (t < 3.0) {
        const typed = typedAt(t);
        const text = part("typed");
        if (text) {
          text.textContent = typed.text;
          text.classList.toggle(styles.bad ?? "", typed.bad);
        }
        const count = part("count");
        if (count) {
          count.innerHTML = typed.slips ? `the same slip <b>×${typed.slips}</b>` : "";
          if (typed.slips) popIn(count, t - typed.slipAt);
        }
        const shake = clamp((t - typed.slipAt) / 0.28);
        const path = [0, -18, 15, -10, 6, 0];
        const i = Math.min(4, Math.floor(shake * 5));
        const c = Number(hero.style.getPropertyValue("--c")) || 1;
        const box = part("typedbox");
        if (box) {
          box.style.transform =
            shake < 1
              ? `translateX(${lerp(path[i] ?? 0, path[i + 1] ?? 0, shake * 5 - i) * c}px)`
              : "";
        }
      }
      if (t >= 11.5 && t < 13.5) {
        const keys = part("keys");
        if (keys) keys.textContent = format(Math.round(countUp(0, TAKE.keys, t - 11.5, 0.95)), 0);
      }
      const slab = panelAt(t);
      if (panel) {
        if (slab) {
          const { panel: p, slidIn } = slab;
          const e = slide(clamp((t - slidIn) / 0.42));
          panel.style.visibility = "visible";
          panel.style.transform = L.portrait
            ? `translateY(${lerp(101, 0, e)}%)`
            : `translateX(${lerp(101, 0, e)}%)`;
          const since = t - p.t;
          if (panel.dataset.t !== String(p.t)) {
            panel.dataset.t = String(p.t);
            const kicker = part("kicker");
            if (kicker) kicker.textContent = p.kicker;
            const say = part("say");
            if (say) {
              say.replaceChildren(
                ...p.say.split(" ").flatMap((w, i) => {
                  const span = document.createElement("span");
                  span.className = styles.word ?? "";
                  span.dataset.d = String(260 + i * 45);
                  span.textContent = w;
                  return i ? [document.createTextNode(" "), span] : [span];
                }),
              );
            }
          }
          popIn(part("kicker"), since);
          const giant = part("giant");
          popIn(giant, since);
          if (giant)
            giant.textContent =
              p.pre + format(countUp(p.from, p.to, since, 0.65), p.digits) + p.post;
          const say = part("say");
          if (say) riseWords(say, since);
        } else panel.style.visibility = "hidden";
      }
      const caption = chipAt(t);
      if (chip) {
        chip.style.visibility = caption ? "visible" : "hidden";
        if (caption) {
          chip.textContent = caption.text;
          popIn(chip, caption.since);
        }
      }
      const mark = ringAt(t);
      if (ring) {
        ring.style.visibility = mark ? "visible" : "hidden";
        if (mark) {
          const e = 1 - (1 - mark.progress) ** 2;
          ring.style.left = `${L.x + mark.x * L.s}px`;
          ring.style.top = `${L.y + mark.y * L.s}px`;
          ring.style.transform = `scale(${lerp(1, 7, e)})`;
          ring.style.opacity = String(1 - e);
        }
      }
      const since = t - END_CARD;
      const ways = part("ways");
      if (t >= END_CARD) {
        const sun = part("sun");
        if (sun) sun.style.transform = `scale(${sunCurve(clamp(since / 0.8))})`;
        popIn(part("bird"), since, 0.12);
        popIn(part("name"), since, 0.24);
        const p = soft(clamp((since - 1.6) / 0.6));
        if (ways) {
          ways.style.opacity = String(p);
          ways.style.transform = `translateY(${lerp(14, 0, p)}px)`;
          ways.dataset.on = String(p > 0);
        }
      } else if (ways) {
        ways.style.opacity = "0";
        ways.dataset.on = "false";
      }
      const sheet = Boolean(slab) && L.portrait;
      const tag = part("tag");
      if (tag) tag.style.opacity = dark || (slab && !L.portrait) ? "0" : "0.72";
      part("right")?.style.setProperty(
        "--fg",
        (slab && !L.portrait) || sheet ? "var(--f-paper)" : "",
      );
      part("left")?.style.setProperty("--fg", sheet ? "var(--f-paper)" : "");
      hero.style.setProperty("--fg", dark ? "var(--f-paper)" : "var(--f-ink)");
      video.style.opacity = t < END_CARD + 0.5 ? "1" : "0";
      const next = t >= END_CARD + 1.9 ? "end" : "playing";
      if (next !== state) {
        state = next;
        hero.dataset.state = next;
        root.dataset.film = next;
      }
      part("left")?.classList.toggle(styles.hidden ?? "", t >= END_CARD - 0.2);
      part("right")?.classList.toggle(styles.hidden ?? "", t >= END_CARD - 0.2);
      tint.content = dark ? "#1b1530" : "#fbf3e4";
    };

    let frameId = 0;
    const loop = () => {
      draw(video.ended ? END : video.currentTime);
      if (!video.paused && !video.ended) frameId = requestAnimationFrame(loop);
    };
    const run = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(loop);
    };
    const finish = () => {
      cancelAnimationFrame(frameId);
      video.pause();
      draw(END);
      setWatched(true);
    };
    playRef.current = () => {
      video.currentTime = 0;
      setPaused(false);
      video.play().then(run, finish);
    };
    skipRef.current = finish;

    const observer = new ResizeObserver(layout);
    observer.observe(hero);
    layout();

    const recording = new URLSearchParams(window.location.search).has("record");
    if (recording) {
      hero.dataset.recording = "true";
      // For filming the page itself: draw any moment on demand, the footage seeked to match.
      (window as unknown as { __film: (t: number) => Promise<void> }).__film = (t) =>
        new Promise((done) => {
          const ready = () => {
            draw(t);
            requestAnimationFrame(() => requestAnimationFrame(() => done()));
          };
          const target = Math.min(t, END - 0.01);
          if (Math.abs(video.currentTime - target) < 1e-4) ready();
          else {
            video.addEventListener("seeked", ready, { once: true });
            video.currentTime = target;
          }
        });
    } else if (still) {
      draw(END);
    } else {
      video.play().then(run, () => draw(END));
    }
    const ended = () => {
      draw(END);
      setWatched(true);
    };
    video.addEventListener("ended", ended);
    video.addEventListener("play", run);
    // A browser that can't play the film still gets the page it ends on.
    video.addEventListener("error", finish);

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      video.removeEventListener("ended", ended);
      video.removeEventListener("play", run);
      video.removeEventListener("error", finish);
      video.pause();
      delete root.dataset.film;
      tint.remove();
    };
  }, [still]);

  const togglePause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play();
      setPaused(false);
    } else {
      video.pause();
      setPaused(true);
    }
  };

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  };

  return (
    <div ref={heroRef} className={styles.hero} data-state="playing">
      <h1 className={styles.hiddenTitle}>Peckless in half a minute</h1>
      <div className={styles.dots} data-part="dots" />
      <video
        ref={videoRef}
        className={styles.video}
        src="/film.mp4"
        muted
        playsInline
        preload={still ? "none" : "auto"}
        tabIndex={-1}
        aria-hidden="true"
      />
      <div className={styles.frame} data-part="frame" />

      <aside className={styles.panel} data-part="panel" aria-live="polite">
        <div className={styles.kicker} data-part="kicker" />
        <div className={`${styles.giant} ${styles.panelGiant}`} data-part="giant" />
        <div className={styles.say} data-part="say" />
      </aside>
      <div className={styles.chip} data-part="chip" />
      <i className={styles.ring} data-part="ring" />

      <section
        className={styles.card}
        data-part="card-hook"
        aria-label="The same slip, three times"
      >
        <div className={styles.count} data-part="count" />
        <div className={styles.typed} data-part="typedbox">
          <span data-part="typed" />
          <i className={styles.caret} />
        </div>
      </section>
      <section className={styles.card} data-part="card-habits">
        <Line size={124}>
          <Words text="Your fingers" delays={[0, 80]} />
          <br />
          <Words text="have habits." delays={[190, 270]} accent={1} />
        </Line>
      </section>
      <section className={styles.card} data-part="card-finds">
        <Line size={138}>
          <Words text="Peckless" delays={[0]} />
          <br />
          <Words text="finds them." delays={[170, 250]} />
        </Line>
      </section>
      <section className={styles.card} data-part="card-keys">
        <div className={`${styles.giant} ${styles.cardGiant}`} data-part="keys">
          0
        </div>
        <Line size={72} as="p">
          <Words text="keys later" delays={[250, 330]} />
        </Line>
      </section>
      <section className={styles.card} data-part="card-right">
        <Line size={170}>
          <Words text="Is it right?" delays={[0, 80, 160]} accent={2} />
        </Line>
      </section>
      <section className={styles.card} data-part="card-drill">
        <Line size={118}>
          <Words text="Then it writes" delays={step(0, 80, 3)} />
          <br />
          <Words text="your next drill." delays={step(220, 80, 3)} />
        </Line>
      </section>
      <section className={`${styles.card} ${styles.end}`} data-part="card-end">
        <div className={styles.sun} data-part="sun" />
        <div data-part="bird">
          <Mascot className={styles.bird} />
        </div>
        <Line size={150} as="p">
          <span data-part="name" style={{ display: "inline-block" }}>
            peckless
          </span>
        </Line>
        <p className={`${styles.line} ${styles.tagline}`}>
          <Words text="Practise what slows you down." delays={step(650, 70, 5)} />
        </p>
        <div className={styles.ways} data-part="ways" data-on="false">
          <button type="button" className={styles.go} onClick={onFlow}>
            Start typing
          </button>
          <button type="button" className={styles.again} onClick={() => playRef.current()}>
            {watched ? "Watch again" : "Watch the film"}
          </button>
        </div>
      </section>

      <div className={`${styles.controls} ${styles.left}`} data-part="left">
        <button type="button" onClick={togglePause} aria-pressed={paused}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {paused ? <path d="M7 4l13 8-13 8z" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" />}
          </svg>
          {paused ? "Play" : "Pause"}
        </button>
        <button type="button" onClick={toggleSound} aria-pressed={!muted}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 9h4l5-4v14l-5-4H4z" />
            <path
              d={muted ? "M17 9l5 6M22 9l-5 6" : "M16.5 8.5a5 5 0 0 1 0 7M19.5 5.5a9 9 0 0 1 0 13"}
            />
          </svg>
          {muted ? "Sound off" : "Sound on"}
        </button>
      </div>
      <div className={`${styles.controls} ${styles.right}`} data-part="right">
        <span className={styles.tag} data-part="tag">
          Demo account, simulated typing
        </span>
        <button type="button" onClick={() => skipRef.current()}>
          Skip
        </button>
      </div>
    </div>
  );
}
