import {
  baseKey,
  createSession,
  fingerFor,
  interpretEdit,
  reduceSession,
  type SessionEvent,
  type SessionState,
  SHIFT_LEFT,
  SHIFT_RIGHT,
  type ShiftSide,
  shiftFor,
} from "@peckless/core";
import { charsAt } from "./ghost.js";

/**
 * The imperative typing controller.
 *
 * React renders the practice screen once; this class then owns the hot path.
 * A keystroke runs the pure reducer, changes one character's class, moves
 * the caret and points the finger guide at the next key. It never touches
 * React state, storage or the network.
 */

export interface ControllerClasses {
  readonly correct: string;
  readonly incorrect: string;
  readonly fixed: string;
  readonly nextKey: string;
  /** A wrong key that is waiting to be corrected (stop on error). */
  readonly miss: string;
  /** A letter the typist skipped by pressing space early. */
  readonly missed: string;
  /** A letter typed past the end of a word. */
  readonly extra: string;
  /** The character to type next, when the text is shown as a strip of tiles. */
  readonly current?: string;
}

export interface ControllerElements {
  readonly input: HTMLTextAreaElement;
  readonly text: HTMLElement;
  readonly caret: HTMLElement;
  readonly timer: HTMLElement;
  readonly keyboard: HTMLElement | null;
  readonly finger: HTMLElement | null;
  /** Where a short warning appears, such as Caps Lock being on. */
  readonly notice?: HTMLElement | null;
  /** The clean streak counter and its bar; both optional. */
  readonly streak?: HTMLElement | null;
  readonly streakBar?: HTMLElement | null;
  /** A second caret that moves at a steady speed, to race against. */
  readonly pace?: HTMLElement | null;
  /** Speed and first try accuracy so far, while typing. */
  readonly liveWpm?: HTMLElement | null;
  readonly liveAccuracy?: HTMLElement | null;
  /** A bar that fills as the time (or the text) runs out. */
  readonly progress?: HTMLElement | null;
}

/** When Backspace works: always, only within the current word, or never. */
export type BackspaceRule = "any" | "word" | "never";

export interface ControllerOptions {
  readonly target: string;
  /** Length of a timed test, or null to type the whole text. */
  readonly durationMs: number | null;
  /** A wrong key is scored, then the cursor waits for the right one. */
  readonly stopOnError?: boolean;
  /** Keep the finger guide hidden until the typist misses a key. */
  readonly guideOnMiss?: boolean;
  readonly classes: ControllerClasses;
  readonly onStart: () => void;
  readonly onFinish: (state: SessionState) => void;
  /** Show the text as one sliding row and keep the next character in place. */
  readonly strip?: boolean;
  /** Called with every event before it is reduced, to record a replayable trace. */
  readonly onEvent?: (event: SessionEvent) => void;
  /** Called after every key that was judged, with whether it was right. */
  readonly onKey?: (clean: boolean) => void;
  readonly backspace?: BackspaceRule;
  /** Words per minute for the pace caret, or null for none. */
  readonly paceWpm?: number | null;
  /**
   * A run to replay instead of a steady speed: correct characters at the end
   * of each second (see ghost.ts). The caret then moves as that run did.
   */
  readonly paceCurve?: ReadonlyArray<number> | null | (() => ReadonlyArray<number> | null);
  /** Glide the caret between letters, or jump straight to each one. */
  readonly smoothCaret?: boolean;
  /**
   * Keep the guide hidden, and show it only after this long without a key:
   * help for a hesitation, never a crutch to read from.
   */
  readonly guideAfterMs?: number;
  /** Keys the guide never shows for, such as keys already learned. */
  readonly guideSkip?: ReadonlySet<string>;
}

const TICK_MS = 100;
const CAPS_NOTICE = "Caps Lock is on";
const DEAD_KEY_NOTICE = "That key waits to combine with the next one, so it is not scored";
/**
 * How quickly the caret closes the gap to its target, in milliseconds. Each
 * frame it covers a fixed share of the remaining distance, so its speed
 * never jumps: it accelerates into a burst of keys and settles as you slow.
 */
const CARET_EASE_MS = 55;
/** A clean streak this long fills the streak bar. */
const FULL_STREAK = 40;

export class PracticeController {
  private state: SessionState;
  private readonly spans: HTMLSpanElement[] = [];
  private readonly keys = new Map<string, HTMLElement>();
  /** Extra letter spans, keyed by the position they pile up in front of. */
  private readonly extraSpans = new Map<number, HTMLSpanElement[]>();
  private activeKey: HTMLElement | undefined;
  private activeShift: HTMLElement | undefined;
  /** The Shift key held right now, when the keyboard says which one. */
  private shiftSide: ShiftSide | undefined;
  /** The browser said the last edit could not be cancelled: `input` follows. */
  private unprevented = false;
  private composing = false;
  private capsLock = false;
  private deadKey = false;
  private tickHandle: number | undefined;
  private lineHeight = 0;
  // Where every character sits, measured once per layout, so a keystroke
  // never has to ask the browser for a position.
  private xs: number[] = [];
  private ys: number[] = [];
  private endX = 0;
  private line = -1;
  private shift = 0;
  private streak = 0;
  private marked = 0;
  private caretX = 0;
  private caretY = 0;
  private targetX = 0;
  private targetY = 0;
  private caretFrame = 0;
  private caretTime = 0;
  private measureFrame = 0;
  private paceFrame = 0;
  private hesitation: number | undefined;
  private readonly resize: ResizeObserver;
  private readonly abort = new AbortController();

  constructor(
    private readonly elements: ControllerElements,
    private readonly options: ControllerOptions,
  ) {
    this.state = createSession({
      target: options.target,
      durationMs: options.durationMs,
      stopOnError: options.stopOnError ?? false,
    });
    for (const key of elements.keyboard?.querySelectorAll<HTMLElement>("[data-key]") ?? []) {
      this.keys.set(key.dataset.key ?? "", key);
    }
    this.renderTarget();
    this.listen();
    this.renderClock(0);
    this.measure();
    this.showStreak();
    this.pointGuide();
    // Positions change when the window, the font or the text width changes.
    this.resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.measureFrame);
      this.measureFrame = requestAnimationFrame(() => this.measure());
    });
    this.resize.observe(elements.text);
    void document.fonts?.ready.then(() => {
      if (!this.abort.signal.aborted) this.measure();
    });
    if (options.guideOnMiss) this.showGuide(false);
    if (options.guideAfterMs !== undefined) this.waitForHesitation();
  }

  /** Hides the guide, then brings it back if the next key takes too long. */
  private waitForHesitation(): void {
    const { guideAfterMs, guideSkip } = this.options;
    if (guideAfterMs === undefined) return;
    window.clearTimeout(this.hesitation);
    this.showGuide(false);
    const next = this.state.target[this.state.cursor];
    if (next === undefined || next === " " || guideSkip?.has(next.toLowerCase())) return;
    // Only a pause in the middle of typing counts; reading the words first doesn't.
    if (this.state.status !== "running") return;
    this.hesitation = window.setTimeout(() => this.showGuide(true), guideAfterMs);
  }

  destroy(): void {
    this.abort.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.measureFrame);
    cancelAnimationFrame(this.caretFrame);
    cancelAnimationFrame(this.paceFrame);
    window.clearTimeout(this.hesitation);
    this.resetPace();
    window.clearInterval(this.tickHandle);
    this.activeKey?.classList.remove(this.options.classes.nextKey);
    this.activeShift?.classList.remove(this.options.classes.nextKey);
  }

  focus(): void {
    this.elements.input.focus({ preventScroll: true });
  }

  private renderTarget(): void {
    const fragment = document.createDocumentFragment();
    for (const char of this.options.target) {
      const span = document.createElement("span");
      span.textContent = char;
      this.spans.push(span);
      fragment.append(span);
    }
    this.elements.text.replaceChildren(fragment);
  }

  /** Reads every character position in one pass. */
  private measure(): void {
    this.lineHeight = Number.parseFloat(getComputedStyle(this.elements.text).lineHeight) || 0;
    this.xs = this.spans.map((span) => span.offsetLeft);
    this.ys = this.spans.map((span) => span.offsetTop);
    const last = this.elements.text.lastElementChild as HTMLElement | null;
    this.endX = last ? last.offsetLeft + last.offsetWidth : 0;
    this.line = -1;
    this.moveCaret();
  }

  private listen(): void {
    const { input } = this.elements;
    const signal = this.abort.signal;

    input.addEventListener(
      "beforeinput",
      (event) => {
        // The input stays empty: every edit becomes a session event instead.
        event.preventDefault();
        this.unprevented = !event.cancelable;
        this.edit(event);
      },
      { signal },
    );
    // With every edit cancelled, `input` should never fire. When it does, the
    // edit either could not be cancelled (already scored above) or skipped
    // `beforeinput` altogether: an old browser, an extension or autofill.
    input.addEventListener(
      "input",
      (event) => {
        const scored = this.unprevented;
        this.unprevented = false;
        if (!this.composing) input.value = "";
        if (!scored && event instanceof InputEvent) this.edit(event);
        else if (!scored) this.apply({ type: "unverified", at: event.timeStamp });
      },
      { signal },
    );
    const modifiers = (event: KeyboardEvent, down: boolean) => {
      if (event.code === "ShiftLeft") this.shiftSide = down ? "left" : undefined;
      else if (event.code === "ShiftRight") this.shiftSide = down ? "right" : undefined;
      this.capsLock = event.getModifierState?.("CapsLock") ?? false;
      if (down) this.deadKey = event.key === "Dead";
      this.showNotice();
    };
    input.addEventListener("keydown", (event) => modifiers(event, true), { signal });
    // Backspace is read from the key itself: Safari sends no `beforeinput` for
    // it while the field is empty, and this field is always empty.
    input.addEventListener(
      "keydown",
      (event) => {
        const plain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing;
        if (event.key !== "Backspace" || !plain || !event.isTrusted) return;
        event.preventDefault();
        this.apply({ type: "backspace", at: event.timeStamp });
      },
      { signal },
    );
    input.addEventListener("keyup", (event) => modifiers(event, false), { signal });
    input.addEventListener(
      "compositionstart",
      (event) => {
        this.composing = true;
        this.apply({ type: "composition", at: event.timeStamp });
      },
      { signal },
    );
    input.addEventListener(
      "compositionend",
      () => {
        this.composing = false;
        input.value = "";
      },
      { signal },
    );
    input.addEventListener("blur", (event) => this.apply({ type: "blur", at: event.timeStamp }), {
      signal,
    });
  }

  /** Scores one browser edit; `beforeinput` and a stray `input` share the rules. */
  private edit(event: InputEvent): void {
    const edit = interpretEdit({
      inputType: event.inputType ?? "",
      data: event.data,
      trusted: event.isTrusted,
    });
    if (!edit) return;
    const at = event.timeStamp;
    this.apply(edit.type === "insert" ? { ...edit, at, shift: this.shiftSide } : { ...edit, at });
  }

  private showNotice(): void {
    const { notice } = this.elements;
    if (!notice) return;
    const text = this.capsLock ? CAPS_NOTICE : this.deadKey ? DEAD_KEY_NOTICE : "";
    if (notice.textContent !== text) notice.textContent = text;
    notice.hidden = text === "";
  }

  /** Backspace within the rules the typist chose. */
  private mayDelete(): boolean {
    const rule = this.options.backspace ?? "any";
    if (rule === "any") return true;
    if (rule === "never") return false;
    const { cursor, extras, target } = this.state;
    // Within the word: letters typed past its end, or a letter of the word itself.
    return Boolean(extras[cursor]) || (cursor > 0 && target[cursor - 1] !== " ");
  }

  private apply(event: SessionEvent): void {
    if (event.type === "backspace" && !this.mayDelete()) return;
    this.options.onEvent?.(event);
    const before = this.state;
    const after = reduceSession(before, event);
    if (after === before) return;
    this.state = after;

    if (before.status === "idle" && after.status !== "idle") {
      this.options.onStart();
      this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
      this.startPace();
    }

    if (after.cursor !== before.cursor) {
      // A key usually moves one place, but space can skip the rest of a word
      // and backspace can step back into the previous one.
      const from = Math.min(before.cursor, after.cursor);
      const to = Math.max(before.cursor, after.cursor);
      for (let position = from; position < to; position++) this.paint(position);
    }
    if (after.extras !== before.extras) this.renderExtras(before.cursor, after.cursor);
    if (after.cursor > before.cursor) {
      this.options.onKey?.(after.firstAttempts[before.cursor] === "correct");
    }
    if (after.cursor !== before.cursor) {
      this.moveCaret();
      this.pointGuide();
      // After a miss the guide shows the next key; a clean key hides it again.
      if (this.options.guideOnMiss && after.cursor > before.cursor) {
        this.showGuide(after.firstAttempts[before.cursor] !== "correct");
      }
      if (this.options.guideAfterMs !== undefined) this.waitForHesitation();
    } else if (after.insertCount > before.insertCount) {
      // Stop on error: mark the key that is still wanted and bring help back.
      this.spans[after.cursor]?.classList.add(this.options.classes.miss);
      if (this.options.guideOnMiss) this.showGuide(true);
      this.options.onKey?.(false);
      this.streak = 0;
      this.showStreak();
    }

    if (after.status === "finished") this.finish();
  }

  private tick(): void {
    const now = performance.now();
    this.apply({ type: "tick", at: now });
    if (this.state.status === "running" && this.state.startedAt !== null) {
      this.renderClock(now - this.state.startedAt);
      this.renderLive(now - this.state.startedAt);
    }
  }

  /** Speed and accuracy so far, for typists who want them while they type. */
  private renderLive(elapsedMs: number): void {
    const { liveWpm, liveAccuracy } = this.elements;
    if (!liveWpm && !liveAccuracy) return;
    let right = 0;
    let tried = 0;
    let standing = 0;
    const { firstAttempts, typed, target, cursor } = this.state;
    for (let position = 0; position < cursor; position++) {
      const first = firstAttempts[position];
      if (first) {
        tried++;
        if (first === "correct") right++;
      }
      if (typed[position] === target[position]) standing++;
    }
    if (liveWpm && elapsedMs > 0) {
      const wpm = String(Math.round(standing / 5 / (elapsedMs / 60_000)));
      if (liveWpm.textContent !== wpm) liveWpm.textContent = wpm;
    }
    if (liveAccuracy && tried > 0) {
      const accuracy = `${Math.floor((right / tried) * 100)}%`;
      if (liveAccuracy.textContent !== accuracy) liveAccuracy.textContent = accuracy;
    }
  }

  /**
   * The pace caret glides from the first key on: at a steady speed, or
   * replaying a past run second by second when given its curve.
   */
  private startPace(): void {
    const { pace } = this.elements;
    const wpm = this.options.paceWpm ?? null;
    // Read when the run starts, so a curve that arrives late still counts.
    const source = this.options.paceCurve ?? null;
    const curve = typeof source === "function" ? source() : source;
    if (!pace || (!wpm && !curve) || this.options.strip) return;
    const perMs = ((wpm ?? 0) * 5) / 60_000;
    const step = () => {
      const { startedAt, status } = this.state;
      if (status !== "running" || startedAt === null) return;
      const elapsed = performance.now() - startedAt;
      const chars = curve ? charsAt(curve, elapsed) : elapsed * perMs;
      const index = Math.min(Math.floor(chars), this.spans.length);
      const x0 = index >= this.spans.length ? this.endX : (this.xs[index] ?? 0);
      const y = this.ys[Math.min(index, this.spans.length - 1)] ?? 0;
      const nextY = this.ys[index + 1];
      const x1 = nextY === y ? (this.xs[index + 1] ?? x0) : x0;
      pace.style.transform = `translate(${x0 + (x1 - x0) * (chars - index)}px, ${y}px)`;
      if (!pace.dataset.running) pace.dataset.running = "true";
      this.paceFrame = requestAnimationFrame(step);
    };
    this.paceFrame = requestAnimationFrame(step);
  }

  private resetPace(): void {
    const { pace } = this.elements;
    if (!pace) return;
    delete pace.dataset.running;
    pace.style.transform = "";
  }

  private finish(): void {
    cancelAnimationFrame(this.paceFrame);
    window.clearTimeout(this.hesitation);
    window.clearInterval(this.tickHandle);
    if (this.options.durationMs !== null) this.renderClock(this.options.durationMs);
    this.options.onFinish(this.state);
  }

  private paint(position: number): void {
    const span = this.spans[position];
    if (!span) return;
    const { classes } = this.options;
    const typed = this.state.typed[position];
    if (typed === null || typed === undefined) {
      // Not standing: either still to come, or skipped with an early space.
      const skipped =
        position < this.state.cursor && this.state.firstAttempts[position] === "incorrect";
      span.className = skipped ? classes.missed : "";
      return;
    }
    const standsCorrect = typed === this.state.target[position];
    const firstWasWrong = this.state.firstAttempts[position] === "incorrect";
    span.className = standsCorrect
      ? firstWasWrong
        ? classes.fixed
        : classes.correct
      : classes.incorrect;
  }

  /** Shows the letters typed past the end of a word, right after that word. */
  private renderExtras(...positions: number[]): void {
    for (const position of new Set(positions)) {
      const wanted = this.state.extras[position] ?? "";
      const spans = this.extraSpans.get(position) ?? [];
      if (spans.length === wanted.length) continue;
      for (const span of spans) span.remove();
      const fresh = [...wanted].map((char) => {
        const span = document.createElement("span");
        span.textContent = char;
        span.className = this.options.classes.extra;
        return span;
      });
      const anchor = this.spans[position] ?? null;
      for (const span of fresh) this.elements.text.insertBefore(span, anchor);
      if (fresh.length > 0) this.extraSpans.set(position, fresh);
      else this.extraSpans.delete(position);
    }
    // Extra letters push the rest of the line along, so positions are read again.
    this.measure();
  }

  private moveCaret(): void {
    const { caret, text } = this.elements;
    const cursor = this.state.cursor;
    const atEnd = cursor >= this.spans.length;
    const x = atEnd ? this.endX : (this.xs[cursor] ?? 0);
    // With extra letters on this word the measured position of the cursor
    // already sits after them, because they are in the text before it.
    const y = this.ys[Math.min(cursor, this.spans.length - 1)] ?? 0;
    const line = this.lineHeight > 0 ? Math.round(y / this.lineHeight) : 0;

    const newLine = line !== this.line;
    if (newLine) {
      // Keep the active line second from the top once the typist moves down.
      const shift = Math.max(0, line - 1) * this.lineHeight;
      if (shift !== this.shift) {
        this.shift = shift;
        text.parentElement?.style.setProperty("--scroll", `${-shift}px`);
      }
      this.line = line;
    }
    if (this.options.strip) {
      // A strip slides under a fixed spot: the next tile is always there.
      const tile = this.spans[cursor];
      const before = this.spans[this.marked];
      if (before && this.options.classes.current)
        before.classList.remove(this.options.classes.current);
      if (tile && this.options.classes.current) tile.classList.add(this.options.classes.current);
      this.marked = cursor;
      const pitch = (this.xs[1] ?? 0) - (this.xs[0] ?? 0);
      const lead = Math.min(x - (this.xs[0] ?? 0), pitch * 2);
      text.style.transform = `translateX(${lead - (x - (this.xs[0] ?? 0))}px)`;
      return;
    }
    this.targetX = x;
    this.targetY = y;
    if (newLine || this.state.status === "idle" || this.options.smoothCaret === false) {
      // A new line is a jump, not a journey across the page.
      this.caretX = x;
      this.caretY = y;
      caret.style.transform = `translate(${x}px, ${y}px)`;
      return;
    }
    if (this.caretFrame === 0) {
      this.caretTime = performance.now();
      this.caretFrame = requestAnimationFrame((now) => this.flow(now));
    }
  }

  /** One frame of caret motion: cover a share of what is left, then repeat. */
  private flow(now: number): void {
    const share = 1 - Math.exp(-(now - this.caretTime) / CARET_EASE_MS);
    this.caretTime = now;
    this.caretX += (this.targetX - this.caretX) * share;
    this.caretY += (this.targetY - this.caretY) * share;
    const settled =
      Math.abs(this.targetX - this.caretX) < 0.25 && Math.abs(this.targetY - this.caretY) < 0.25;
    if (settled) {
      this.caretX = this.targetX;
      this.caretY = this.targetY;
    }
    this.elements.caret.style.transform = `translate(${this.caretX}px, ${this.caretY}px)`;
    this.caretFrame = settled ? 0 : requestAnimationFrame((time) => this.flow(time));
  }

  private showStreak(): void {
    const { streak, streakBar } = this.elements;
    if (streak) streak.textContent = String(this.streak);
    if (streakBar) {
      streakBar.style.transform = `scaleX(${Math.min(1, this.streak / FULL_STREAK)})`;
    }
  }

  /** The guide slides up from the bottom edge and back down again. */
  private showGuide(visible: boolean): void {
    const dock = this.elements.keyboard?.closest<HTMLElement>("[data-dock]");
    if (dock) dock.dataset.open = String(visible);
  }

  /** Highlights the next key and names the finger that should press it. */
  private pointGuide(): void {
    const { nextKey } = this.options.classes;
    this.activeKey?.classList.remove(nextKey);
    const char = this.state.target[this.state.cursor];
    this.activeShift?.classList.remove(nextKey);
    this.activeKey = char === undefined ? undefined : this.keys.get(baseKey(char));
    this.activeKey?.classList.add(nextKey);
    const side = char === undefined ? null : shiftFor(char);
    this.activeShift = side ? this.keys.get(side === "left" ? SHIFT_LEFT : SHIFT_RIGHT) : undefined;
    this.activeShift?.classList.add(nextKey);
    // The hands light the finger for the key, and the pinky that holds Shift.
    // Light the column of keys that belongs to the finger for this key.
    const board = this.elements.keyboard;
    if (board) board.dataset.finger = this.activeKey?.dataset.f ?? "";

    const { finger } = this.elements;
    if (!finger) return;
    const name = char === undefined ? null : fingerFor(char);
    const label = char === " " ? "space" : char;
    const press = name && label ? `${label} with your ${name}` : "";
    finger.textContent = side && press ? `hold ${side} Shift, then ${press}` : press;
  }

  /** Timed tests count down; whole text drills count up. */
  private renderClock(elapsedMs: number): void {
    const { durationMs } = this.options;
    const seconds =
      durationMs === null
        ? Math.floor(elapsedMs / 1000)
        : Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000));
    const label = String(seconds);
    if (this.elements.timer.textContent !== label) this.elements.timer.textContent = label;
    const { progress } = this.elements;
    if (progress) {
      const done =
        durationMs === null
          ? this.state.cursor / Math.max(1, this.spans.length)
          : Math.min(1, elapsedMs / durationMs);
      progress.style.transform = `scaleX(${done.toFixed(4)})`;
    }
  }
}
