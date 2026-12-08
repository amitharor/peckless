import styles from "./Menu.module.css";

type Page = "history" | "settings";

/** History and Settings are pages; the header links to them. */
export function HeaderMenu<S extends string>({
  screen,
  onPage,
}: {
  screen: S;
  onPage: (page: Page) => void;
}) {
  return (
    <>
      {(["history", "settings"] as const).map((page) => {
        const current = (screen as string) === page;
        return (
          <button
            key={page}
            type="button"
            className={current ? `${styles.trigger} ${styles.triggerOn}` : styles.trigger}
            aria-current={current ? "page" : undefined}
            onClick={() => onPage(page)}
          >
            {page === "history" ? "History" : "Settings"}
          </button>
        );
      })}
    </>
  );
}
