import {
  baseKey,
  createSession,
  fingerFor,
  reduceSession,
  type SessionEvent,
  type SessionState,
  SHIFT_LEFT,
  SHIFT_RIGHT,
  type ShiftSide,
  shiftFor,
} from "@peckless/core";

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
}

export interface ControllerElements {
  readonly input: HTMLInputElement;
  readonly text: HTMLElement;
  readonly caret: HTMLElement;
  readonly timer: HTMLElement;
  readonly keyboard: HTMLElement | null;
  readonly finger: HTMLElement | null;
  /** The clean streak counter and its bar; both optional. */
  readonly streak?: HTMLElement | null;
  readonly streakBar?: HTMLElement | null;
}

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
}

const TICK_MS = 100;
/** A clean streak this long fills the streak bar. */
const FULL_STREAK = 40;
const CALM = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export class PracticeController {
  private state: SessionState;
  private readonly spans: HTMLSpanElement[] = [];
  private readonly keys = new Map<string, HTMLElement>();
  private activeKey: HTMLElement | undefined;
  private activeShift: HTMLElement | undefined;
  /** The Shift key held right now, when the keyboard says which one. */
  private shiftSide: ShiftSide | undefined;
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
  private measureFrame = 0;
  private readonly rider: Element | null;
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
    this.rider = elements.caret.firstElementChild;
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
  }

  destroy(): void {
    this.abort.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.measureFrame);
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
    const last = this.spans[this.spans.length - 1];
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
        const at = event.timeStamp;
        switch (event.inputType) {
          case "insertText":
            if (event.data) {
              this.apply({ type: "insert", char: event.data, at, shift: this.shiftSide });
            }
            break;
          case "deleteContentBackward":
            this.apply({ type: "backspace", at });
            break;
          case "insertFromPaste":
          case "insertFromDrop":
          case "insertReplacementText":
            this.apply({ type: "paste", at });
            break;
          default:
            break;
        }
      },
      { signal },
    );
    const shiftKey = (event: KeyboardEvent, down: boolean) => {
      if (event.code === "ShiftLeft") this.shiftSide = down ? "left" : undefined;
      else if (event.code === "ShiftRight") this.shiftSide = down ? "right" : undefined;
    };
    input.addEventListener("keydown", (event) => shiftKey(event, true), { signal });
    input.addEventListener("keyup", (event) => shiftKey(event, false), { signal });
    input.addEventListener(
      "compositionstart",
      (event) => this.apply({ type: "composition", at: event.timeStamp }),
      { signal },
    );
    input.addEventListener("blur", (event) => this.apply({ type: "blur", at: event.timeStamp }), {
      signal,
    });
  }

  private apply(event: SessionEvent): void {
    const before = this.state;
    const after = reduceSession(before, event);
    if (after === before) return;
    this.state = after;

    if (before.status === "idle" && after.status !== "idle") {
      this.options.onStart();
      this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
    }

    if (after.cursor > before.cursor) {
      this.paint(before.cursor);
      const clean = after.firstAttempts[before.cursor] === "correct";
      this.streak = clean ? this.streak + 1 : 0;
      this.showStreak();
      this.react(clean);
    } else if (after.cursor < before.cursor) this.clear(after.cursor);
    if (after.cursor !== before.cursor) {
      this.moveCaret();
      this.pointGuide();
      if (this.options.guideOnMiss) this.showGuide(false);
    } else if (after.insertCount > before.insertCount) {
      // Stop on error: mark the key that is still wanted and bring help back.
      this.spans[after.cursor]?.classList.add(this.options.classes.miss);
      if (this.options.guideOnMiss) this.showGuide(true);
      this.streak = 0;
      this.showStreak();
      this.react(false);
    }

    if (after.status === "finished") this.finish();
  }

  private tick(): void {
    const now = performance.now();
    this.apply({ type: "tick", at: now });
    if (this.state.status === "running" && this.state.startedAt !== null) {
      this.renderClock(now - this.state.startedAt);
    }
  }

  private finish(): void {
    window.clearInterval(this.tickHandle);
    if (this.options.durationMs !== null) this.renderClock(this.options.durationMs);
    this.options.onFinish(this.state);
  }

  private paint(position: number): void {
    const span = this.spans[position];
    if (!span) return;
    const { classes } = this.options;
    const standsCorrect = this.state.typed[position] === this.state.target[position];
    const firstWasWrong = this.state.firstAttempts[position] === "incorrect";
    span.className = standsCorrect
      ? firstWasWrong
        ? classes.fixed
        : classes.correct
      : classes.incorrect;
  }

  private clear(position: number): void {
    const span = this.spans[position];
    if (span) span.className = "";
  }

  private moveCaret(): void {
    const { caret, text } = this.elements;
    const cursor = this.state.cursor;
    const atEnd = cursor >= this.spans.length;
    const x = atEnd ? this.endX : (this.xs[cursor] ?? 0);
    const y = this.ys[Math.min(cursor, this.spans.length - 1)] ?? 0;
    const line = this.lineHeight > 0 ? Math.round(y / this.lineHeight) : 0;

    // The caret glides along a line but snaps to the start of the next one.
    if (line !== this.line) {
      caret.style.transitionDuration = "0ms";
      requestAnimationFrame(() => {
        caret.style.transitionDuration = "";
      });
      // Keep the active line second from the top once the typist moves down.
      const shift = Math.max(0, line - 1) * this.lineHeight;
      if (shift !== this.shift) {
        this.shift = shift;
        text.parentElement?.style.setProperty("--scroll", `${-shift}px`);
      }
      this.line = line;
    }
    caret.style.transform = `translate(${x}px, ${y}px)`;
  }

  private showStreak(): void {
    const { streak, streakBar } = this.elements;
    if (streak) streak.textContent = String(this.streak);
    if (streakBar) {
      streakBar.style.transform = `scaleX(${Math.min(1, this.streak / FULL_STREAK)})`;
    }
  }

  /** Peck hops on a clean key and shakes on a miss. Runs off the main path. */
  private react(clean: boolean): void {
    if (CALM || !this.rider) return;
    this.rider.animate(
      clean
        ? [
            { transform: "translate(-50%, 0)" },
            { transform: "translate(-50%, -0.22em) rotate(-6deg)" },
            { transform: "translate(-50%, 0)" },
          ]
        : [
            { transform: "translate(-50%, 0)" },
            { transform: "translate(-68%, 0) rotate(-12deg)" },
            { transform: "translate(-32%, 0) rotate(12deg)" },
            { transform: "translate(-50%, 0)" },
          ],
      { duration: clean ? 130 : 220, easing: "ease-out" },
    );
  }

  private showGuide(visible: boolean): void {
    const { keyboard, finger } = this.elements;
    if (keyboard) keyboard.hidden = !visible;
    const hint = finger?.parentElement;
    if (hint) hint.hidden = !visible;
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
  }
}
