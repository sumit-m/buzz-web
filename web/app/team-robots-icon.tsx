/** Agent teams: two of the app's robots (src/shared/design-system/icons/
 * Robot.tsx), a big one in front at the lower left and a smaller one beside
 * it, higher up at the right, at a 1px stroke. Drawn for the empty Teams
 * tab, at 32px, and before the team form's title. */
export function TeamRobotsIcon({
  size,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform="translate(11.2 2.3) scale(0.46)" strokeWidth={1 / 0.46}>
        <Robot />
      </g>
      <g transform="translate(-1.9 6.3) scale(0.8)" strokeWidth={1 / 0.8}>
        <Robot />
      </g>
    </svg>
  );
}

function Robot() {
  return (
    <>
      <rect x="4.75" y="7" width="14.5" height="13.25" rx="4.5" />
      <path d="M12 7V2.5M3.25 11.5v4.25M20.75 11.5v4.25" />
      <circle cx="9" cy="13.25" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="13.25" r="1.5" fill="currentColor" stroke="none" />
    </>
  );
}
