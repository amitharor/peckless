import { createSession, reduceSession, type SessionEvent, type SessionState } from "@peckless/core";

/**
 * The imperative typing controller.
 *
 * React renders the practice screen once; this class then owns the hot path.
 * A keystroke runs the pure reducer, changes one character's class and moves
 * the caret. It never touches React state, storage or the network.
 */

export interface ControllerClasses {
  readonly correct: string;
  readonly incorrect: string;
  readonly fixed: string;
}

export interface ControllerElements {
  readonly input: HTMLInputElement;
  readonly text: HTMLElement;
  readonly caret: HTMLElement;
  readonly timer: HTMLElement;
}

export interface ControllerOptions {
  readonly target: string;
  readonly durationMs: number;
  readonly classes: ControllerClasses;
  readonly onStart: () => void;
  readonly onFinish: (state: SessionState) => void;
}

const TICK_MS = 100;

export class PracticeController {
  private state: SessionState;
  private readonly spans: HTMLSpanElement[] = [];
  private tickHandle: number | undefined;
  private lineHeight = 0;
  private readonly abort = new AbortController();

  constructor(
    private readonly elements: ControllerElements,
    private readonly options: ControllerOptions,
  ) {
    this.state = createSession({ target: options.target, durationMs: options.durationMs });
    this.renderTarget();
    this.listen();
    this.renderTimer(options.durationMs);
    this.moveCaret();
  }

  destroy(): void {
    this.abort.abort();
    window.clearInterval(this.tickHandle);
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
    this.lineHeight = Number.parseFloat(getComputedStyle(this.elements.text).lineHeight) || 0;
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
            if (event.data) this.apply({ type: "insert", char: event.data, at });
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

    if (after.cursor > before.cursor) this.paint(before.cursor);
    else if (after.cursor < before.cursor) this.clear(after.cursor);
    if (after.cursor !== before.cursor) this.moveCaret();

    if (after.status === "finished") this.finish();
  }

  private tick(): void {
    const now = performance.now();
    this.apply({ type: "tick", at: now });
    if (this.state.status !== "running" || this.state.startedAt === null) return;
    this.renderTimer(this.options.durationMs - (now - this.state.startedAt));
  }

  private finish(): void {
    window.clearInterval(this.tickHandle);
    this.renderTimer(0);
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
    const span = this.spans[this.state.cursor] ?? this.spans[this.spans.length - 1];
    if (!span) return;
    const atEnd = this.state.cursor >= this.spans.length;
    const x = span.offsetLeft + (atEnd ? span.offsetWidth : 0);
    const y = span.offsetTop;
    caret.style.transform = `translate(${x}px, ${y}px)`;

    // Keep the active line second from the top once the typist moves down.
    if (this.lineHeight > 0) {
      const line = Math.round(y / this.lineHeight);
      const shift = Math.max(0, line - 1) * this.lineHeight;
      text.parentElement?.style.setProperty("--scroll", `${-shift}px`);
    }
  }

  private renderTimer(remainingMs: number): void {
    const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const label = String(seconds);
    if (this.elements.timer.textContent !== label) this.elements.timer.textContent = label;
  }
}
