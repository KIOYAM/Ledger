/**
 * The app mark: a proof pulse. It is drawn rather than borrowed from an icon
 * set so the identity is not a stock glyph, and it reads at 20px.
 */
export default function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="0.75" y="0.75" width="22.5" height="22.5" rx="6" stroke="var(--pg-hairline-strong)" />
      <path
        d="M4.5 14.5h3.2l2.1-6.4 3 11.8 2.3-7.2 1.4 3.3h3"
        stroke="var(--pg-accent)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="19.4" cy="16" r="1.6" fill="var(--pg-accent)" />
    </svg>
  );
}
