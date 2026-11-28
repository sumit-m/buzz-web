// LOCAL DIVERGENCE (buzz-web): Bestie's mark, an agent with a heart, drawn
// as Tabler draws user-heart: a robot head whose corner gives way to
// user-heart's small heart.
import { forwardRef } from "react";
import type { IconProps } from "./createDecorativeIcon";

export const RobotHeartArtwork = forwardRef<SVGSVGElement, IconProps>(
  function RobotHeartArtwork(
    { size = "1em", color = "currentColor", title, ...props },
    ref,
  ) {
    return (
      <svg
        ref={ref}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        color={color}
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {title && <title>{title}</title>}
        <path d="M12 19H7a4 4 0 0 1 -4 -4v-4a4 4 0 0 1 4 -4h6a4 4 0 0 1 4 4v2" />
        <path d="M10 7V3" />
        <g fill="currentColor" stroke="none">
          <circle cx="7.5" cy="12.5" r="1.2" />
          <circle cx="12.5" cy="12.5" r="1.2" />
        </g>
        <path d="M18 22l3.35 -3.284a2.143 2.143 0 0 0 .005 -3.071a2.242 2.242 0 0 0 -3.129 -.006l-.224 .22l-.223 -.22a2.242 2.242 0 0 0 -3.128 -.006a2.143 2.143 0 0 0 -.006 3.071l3.355 3.296" />
      </svg>
    );
  },
);
