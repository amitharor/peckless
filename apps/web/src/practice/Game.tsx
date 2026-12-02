import { WORDS } from "@peckless/core";
import { useEffect, useRef, useState } from "react";
import styles from "./Game.module.css";
import { playKey, playMiss, playWin, soundOn } from "./sound.js";

interface Drop {
  readonly id: number;
  readonly text: string;
  /** How many of its characters have been typed. */
  done: number;
  x: number;
  y: number;
  readonly speed: number;
  element: HTMLDivElement | null;
}

export interface GameResult {
  readonly score: number;
  readonly caught: number;
  readonly ms: number;
}

const LIVES = 3;
/** Points at which whole words start to fall instead of single keys. */
const WORDS_FROM = 150;

/**
 * Peck Drop: keys fall, and each one typed before it lands is caught. It
 * only ever uses keys the typist has already learned, so it is practice
 * that happens to be a game. It speeds up for as long as you keep up.
 */
export function Game({
  keys,
  best,
  onDone,
  onAgain,
  onExit,
}: {
  keys: string;
  best: number;
  onDone: (result: GameResult) => void;
  onAgain: () => void;
  onExit: () => void;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [combo, setCombo] = useState(0);
  const [over, setOver] = useState<GameResult | null>(null);
  // The best score as it stood when this game began, to call a new record.
  const bestBefore = useRef(best).current;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // biome-ignore lint/correctness/useExhaustiveDependencies: one game per mount
  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const letters = [...keys];
    const allowed = new Set(letters);
    const words = WORDS.filter(
      (word) =>
        word.length >= 2 && word.length <= 5 && [...word].every((char) => allowed.has(char)),
    );
    const drops: Drop[] = [];
    let nextId = 0;
    let points = 0;
    let left = LIVES;
    let streak = 0;
    let caught = 0;
    let active: Drop | null = null;
    let last = performance.now();
    const started = last;
    let untilSpawn = 400;
    let frame = 0;
    let ended = false;

    const spawn = () => {
      const useWord = points >= WORDS_FROM && words.length >= 8 && Math.random() < 0.6;
      const text = useWord
        ? (words[Math.floor(Math.random() * words.length)] ?? "f")
        : (letters[Math.floor(Math.random() * letters.length)] ?? "f");
      const element = document.createElement("div");
      element.className = styles.drop ?? "";
      element.textContent = text;
      field.append(element);
      const width = field.clientWidth;
      drops.push({
        id: nextId++,
        text,
        done: 0,
        x: 24 + Math.random() * Math.max(1, width - 48 - element.offsetWidth),
        y: -60,
        // Faster with every 100 points, and a little variety between drops.
        speed: (0.055 + Math.min(0.11, points / 6000)) * (0.85 + Math.random() * 0.3),
        element,
      });
    };

    const remove = (drop: Drop, className: string) => {
      drops.splice(drops.indexOf(drop), 1);
      if (active === drop) active = null;
      const { element } = drop;
      if (!element) return;
      element.classList.add(className);
      window.setTimeout(() => element.remove(), 220);
    };

    const finish = () => {
      ended = true;
      cancelAnimationFrame(frame);
      const result = { score: points, caught, ms: performance.now() - started };
      if (soundOn()) playWin(points > 0 ? 3 : 1);
      setOver(result);
      doneRef.current(result);
    };

    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      untilSpawn -= dt;
      if (untilSpawn <= 0) {
        spawn();
        untilSpawn = Math.max(520, 1500 - points * 1.6);
      }
      const floor = field.clientHeight - 46;
      for (const drop of [...drops]) {
        drop.y += drop.speed * dt;
        if (drop.element) drop.element.style.transform = `translate(${drop.x}px, ${drop.y}px)`;
        if (drop.y >= floor) {
          remove(drop, styles.lost ?? "");
          left--;
          streak = 0;
          setLives(left);
          setCombo(0);
          if (soundOn()) playMiss();
        }
      }
      if (left <= 0) finish();
      else frame = requestAnimationFrame(tick);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onExit();
        return;
      }
      if (ended && event.key === "Enter") {
        event.preventDefault();
        onAgain();
        return;
      }
      if (ended || event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      const key = event.key.toLowerCase();
      // Stay on the drop being typed; otherwise take the lowest one that starts with this key.
      const target =
        active ?? drops.filter((drop) => drop.text[0] === key).sort((a, b) => b.y - a.y)[0] ?? null;
      if (!target || target.text[target.done] !== key) {
        streak = 0;
        setCombo(0);
        if (soundOn()) playMiss();
        return;
      }
      target.done++;
      active = target;
      if (soundOn()) playKey();
      if (target.element) {
        target.element.innerHTML = `<b>${target.text.slice(0, target.done)}</b>${target.text.slice(target.done)}`;
        target.element.classList.add(styles.locked ?? "");
      }
      if (target.done >= target.text.length) {
        streak++;
        caught++;
        points += target.text.length * 10 + Math.min(streak, 20);
        setScore(points);
        setCombo(streak);
        remove(target, styles.caught ?? "");
      }
    };

    window.addEventListener("keydown", onKey);
    frame = requestAnimationFrame(tick);
    return () => {
      ended = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <section data-learn className={styles.game}>
      <div className={styles.bar}>
        <strong className={styles.score}>{score}</strong>
        <span className={styles.label}>points</span>
        <span className={styles.combo}>{combo > 1 ? `${combo} in a row` : ""}</span>
        <span className={styles.lives} role="img" aria-label={`${lives} lives left`}>
          {Array.from({ length: LIVES }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional lives
            <i key={index} className={index < lives ? styles.life : styles.lifeGone} />
          ))}
        </span>
      </div>
      <div ref={fieldRef} className={styles.field}>
        {over && (
          <div className={styles.over}>
            <h1>{over.score > bestBefore ? "New best." : "Game over."}</h1>
            <p>
              <strong>{over.score}</strong> points, {over.caught} caught. Best:{" "}
              {Math.max(bestBefore, over.score)}.
            </p>
            <p className={styles.soft}>+{Math.min(600, Math.round(over.score / 2))} XP</p>
            <div className={styles.buttons}>
              <button type="button" className={styles.again} onClick={onAgain}>
                Play again <kbd>Enter</kbd>
              </button>
              <button type="button" className={styles.back} onClick={onExit}>
                Back to the course
              </button>
            </div>
          </div>
        )}
        <div className={styles.ground} />
      </div>
      <p className={styles.soft}>
        Type each key before it lands. Words start falling at {WORDS_FROM} points. Esc leaves.
      </p>
    </section>
  );
}
