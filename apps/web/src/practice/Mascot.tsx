/** Peck, the Peckless bird. An original mark: keep it simple and round. */
export function Mascot({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 64 64" role="img" aria-label="Peck, the Peckless bird">
      <ellipse cx="29" cy="37" rx="18" ry="17" fill="var(--yolk)" />
      <path d="M45 32l12 4-12 5z" fill="var(--beak)" />
      <circle cx="36" cy="31" r="3.2" fill="var(--ink)" />
      <path d="M15 39c5-7 13-7 17 0-4 6-12 7-17 0z" fill="var(--yolk-deep)" />
      <path d="M25 53v6M33 53v6" stroke="var(--beak)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
