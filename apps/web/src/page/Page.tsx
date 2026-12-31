import { type ReactNode, useEffect, useState } from "react";
import styles from "../settings/Settings.module.css";

/**
 * The long page template from docs/design.md: a title, one line saying what
 * the page is for, a numbered index that follows the reader, and sections
 * with words on the left and a picture of the point on the right.
 */

export interface PageSection {
  readonly id: string;
  readonly title: string;
  readonly group?: string;
}

export function Page({
  title,
  subtitle,
  sections,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  sections: ReadonlyArray<PageSection>;
  children: ReactNode;
}) {
  const [active, setActive] = useState<string>(sections[0]?.id ?? "");
  const ids = sections.map((section) => section.id).join(" ");
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    for (const id of ids.split(" ")) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [ids]);
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
      </div>
      <label className={styles.sectionPicker}>
        Jump to section
        <select
          value={active}
          onChange={(event) => {
            const id = event.target.value;
            setActive(id);
            document.getElementById(id)?.scrollIntoView({
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                ? "auto"
                : "smooth",
            });
          }}
        >
          {sections
            .filter((section) => !section.group)
            .map((section) => (
              <option key={section.id} value={section.id}>
                {section.title}
              </option>
            ))}
          {Array.from(
            new Set(sections.flatMap((section) => (section.group ? [section.group] : []))),
          ).map((group) => (
            <optgroup key={group} label={group}>
              {sections
                .filter((section) => section.group === group)
                .map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div className={styles.body}>
        <nav className={styles.index} aria-label="Sections">
          {sections.map((section, index) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className={active === section.id ? styles.indexOn : styles.indexItem}
              aria-current={active === section.id ? "true" : undefined}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(section.id)?.scrollIntoView({
                  behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                    ? "auto"
                    : "smooth",
                });
              }}
            >
              <span className={styles.indexNumber}>{String(index + 1).padStart(2, "0")}</span>
              {section.title}
            </a>
          ))}
        </nav>
        <div className={styles.sections}>{children}</div>
      </div>
    </div>
  );
}

export function Section({
  index,
  id,
  title,
  lead,
  control,
  preview,
  wide = false,
}: {
  index: number;
  id: string;
  title: string;
  lead: ReactNode;
  control?: ReactNode;
  /** Left out for sections whose effect shows in a preview shared with others. */
  preview?: ReactNode;
  /** Words above a full width picture, for charts that need the room. */
  wide?: boolean;
}) {
  return (
    <section
      id={id}
      className={wide ? `${styles.section} ${styles.wide}` : styles.section}
      aria-labelledby={`${id}-title`}
    >
      <div className={styles.sectionText}>
        <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>
        <h2 id={`${id}-title`} className={styles.sectionTitle}>
          {title}
        </h2>
        {typeof lead === "string" ? <p className={styles.lead}>{lead}</p> : lead}
        {control}
      </div>
      {preview ? <div className={styles.preview}>{preview}</div> : null}
    </section>
  );
}
