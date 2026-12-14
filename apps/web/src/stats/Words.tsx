import type { CSSProperties } from "react";
import type { ProblemWord } from "./filters.js";
import { motion, nth, Stage } from "./motion.js";
import styles from "./Words.module.css";

/**
 * The words that cost you most, one row each: how often you slipped on
 * it and how fast you type it against your usual speed, then one button to
 * practise them all.
 */
export function Words({
  words,
  onPractice,
}: {
  words: ReadonlyArray<ProblemWord>;
  onPractice?: ((words: ReadonlyArray<string>) => void) | undefined;
}) {
  const top = Math.max(...words.map((item) => item.cost), 0.01);
  return (
    <figure className={styles.panel}>
      <Stage as="ol" className={styles.list}>
        {words.map((item, index) => {
          const slower = item.slower !== null && item.slower >= 0.1;
          return (
            <li
              key={item.word}
              className={`${styles.row} ${motion.rise}`}
              style={nth(index, { "--step": "70ms" })}
            >
              <span className={styles.word}>{item.word}</span>
              <span className={styles.bar} aria-hidden="true">
                <i
                  className={motion.grow}
                  style={
                    {
                      "--share": item.cost / top,
                      "--i": index,
                      "--step": "70ms",
                      "--after": "250ms",
                    } as CSSProperties
                  }
                />
              </span>
              <span className={styles.fact} data-bad={item.missed > 0 || undefined}>
                {item.missed === 0 ? "never missed" : `missed ${item.missed} of ${item.seen}`}
              </span>
              <span className={styles.fact} data-bad={slower || undefined}>
                {item.slower === null
                  ? "not timed yet"
                  : item.slower >= 0.05
                    ? `${Math.round(item.slower * 100)}% slower`
                    : "usual speed"}
              </span>
            </li>
          );
        })}
      </Stage>
      <figcaption className={styles.foot}>
        <span>
          Slower means than the other words in the same runs. Bars add share missed to how much
          slower.
        </span>
        {onPractice && (
          <button
            type="button"
            className={styles.practise}
            onClick={() => onPractice(words.map((item) => item.word))}
          >
            Practise these {words.length} words
          </button>
        )}
      </figcaption>
    </figure>
  );
}
