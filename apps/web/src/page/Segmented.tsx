import styles from "../settings/Settings.module.css";

/** Pill choices: two to four exclusive options in one pill (docs/design.md). */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = [],
}: {
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (next: T) => void;
  /** Options that can't be chosen right now. */
  disabled?: ReadonlyArray<T>;
}) {
  return (
    <div className={styles.segmented} role="radiogroup" aria-label={label}>
      {options.map(([option, text]) => (
        // biome-ignore lint/a11y/useSemanticElements: a pill group reads better than native radios
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          className={value === option ? styles.segmentOn : styles.segment}
          disabled={disabled.includes(option)}
          onClick={() => onChange(option)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
