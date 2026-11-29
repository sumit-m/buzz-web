import { useId } from "react";

/** Agent teams: three of the app's robots (src/shared/design-system/icons/
 * Robot.tsx), one raised in front and two lower behind it, at a 1px stroke.
 * Drawn for the empty Teams tab, at 32px. */
export function TeamRobotsIcon() {
  const mask = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <mask
        id={mask}
        maskUnits="userSpaceOnUse"
        x="0"
        y="0"
        width="24"
        height="24"
      >
        <rect width="24" height="24" fill="white" />
        <g fill="black" stroke="none">
          <rect x="6.5" y="5.31" width="11.01" height="10.29" rx="3.91" />
          <rect x="5.63" y="7.92" width="12.75" height="5.06" rx="1.3" />
          <rect x="10.7" y="2.7" width="2.6" height="5.21" rx="1.3" />
        </g>
      </mask>
      <g mask={`url(#${mask})`}>
        <g transform="translate(-0.76 9.2) scale(0.48)" strokeWidth={2.08}>
          <Robot />
        </g>
      </g>
      <g mask={`url(#${mask})`}>
        <g transform="translate(13.24 9.2) scale(0.48)" strokeWidth={2.08}>
          <Robot />
        </g>
      </g>
      <g transform="translate(5.04 2.55) scale(0.58)" strokeWidth={1.72}>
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
