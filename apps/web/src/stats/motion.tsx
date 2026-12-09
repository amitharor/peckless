import {
  type CSSProperties,
  type ElementType,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import styles from "./Motion.module.css";

/**
 * Motion for the Stats page. Nothing moves until it scrolls into view, it
 * moves once, and it always lands on the real value: an animation only
 * changes how a number or a mark gets there. With reduced motion on,
 * everything is simply there.
 */

export const reducedMotion = () =>
  typeof window === "undefined" ||
  typeof IntersectionObserver === "undefined" ||
  Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** True once the element has been at least a quarter on screen. */
export function useSeen<T extends Element>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(reducedMotion);
  useEffect(() => {
    if (seen) return;
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen, threshold]);
  return [ref, seen] as const;
}

const ease = (t: number) => 1 - (1 - t) ** 3;

/** Goes from 0 to 1 over `ms` once `active`, eased; 1 straight away without motion. */
export function useTween(active: boolean, ms: number, delay = 0) {
  const [t, setT] = useState(() => (reducedMotion() ? 1 : 0));
  useEffect(() => {
    if (!active || reducedMotion()) {
      if (active) setT(1);
      return;
    }
    let frame = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const raw = Math.min(1, Math.max(0, (now - start) / ms));
      setT(ease(raw));
      if (raw < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, ms, delay]);
  return t;
}

/**
 * A box whose marks animate in when it is seen. Marks opt in with the
 * classes from Motion.module.css and a `--i` for their place in line.
 */
export function Stage({
  as: Tag = "div",
  children,
  ...rest
}: {
  as?: ElementType;
  children: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  [attribute: string]: unknown;
}) {
  const [ref, seen] = useSeen<HTMLElement>();
  return (
    <Tag ref={ref} {...rest} data-stage="" data-seen={seen || undefined}>
      {children}
    </Tag>
  );
}

/**
 * A number that counts up to its value when seen. Screen readers and
 * anything reading the page get the final value at once.
 */
export function CountUp({
  value,
  format = (number) => String(Math.round(number)),
  ms = 1100,
  from = 0,
}: {
  value: number;
  format?: (value: number) => string;
  ms?: number;
  from?: number;
}) {
  const [ref, seen] = useSeen<HTMLSpanElement>(0.5);
  const t = useTween(seen, ms);
  const shown = format(from + (value - from) * t);
  const final = format(value);
  return (
    <span ref={ref} className={styles.count}>
      <span aria-hidden="true">{shown}</span>
      <span className={styles.hidden}>{final}</span>
    </span>
  );
}

/** Place in line for a staggered mark. */
export const nth = (index: number, extra: Record<string, number | string> = {}) =>
  ({ "--i": index, ...extra }) as CSSProperties;

export { styles as motion };
