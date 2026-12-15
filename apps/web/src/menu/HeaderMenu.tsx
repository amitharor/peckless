import styles from "./Menu.module.css";

const PAGE_NAMES = { stats: "Stats", film: "Film", settings: "Settings" } as const;

type Page = "stats" | "film" | "settings";

/** Stats, Film and Settings are pages; the header links to them. */
export function HeaderMenu<S extends string>({
  screen,
  onPage,
}: {
  screen: S;
  onPage: (page: Page) => void;
}) {
  return (
    // One group, so the page links wrap together and never split apart.
    <nav className={styles.pages} aria-label="Pages">
      {(["stats", "film", "settings"] as const).map((page) => {
        const current = (screen as string) === page;
        return (
          <button
            key={page}
            type="button"
            className={current ? `${styles.trigger} ${styles.triggerOn}` : styles.trigger}
            aria-current={current ? "page" : undefined}
            onClick={() => onPage(page)}
          >
            {PAGE_NAMES[page]}
          </button>
        );
      })}
    </nav>
  );
}
