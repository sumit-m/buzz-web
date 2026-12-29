import { forwardRef } from "react";
import {
  defineIcon,
  type IconProps,
} from "../../src/shared/design-system/icons/createDecorativeIcon";

/** The Terminal's icon (plugins/terminal): Tabler's boxed prompt with the
 * prompt drawn larger, so that it still reads at 16px. */
const TerminalArtwork = forwardRef<SVGSVGElement, IconProps>(
  function TerminalArtwork({ size = "1em", ...props }, ref) {
    return (
      <svg
        ref={ref}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
      >
        <rect x="2.75" y="3.75" width="18.5" height="16.5" rx="2.5" />
        <path d="M6.75 8.25l4 3.75l-4 3.75" />
        <path d="M13 15.75h4.5" />
      </svg>
    );
  },
);

export const TerminalIcon = defineIcon("custom", TerminalArtwork, {
  meaning: "Terminal",
  category: "Product mark",
  provenance: "Tabler's terminal-2 with the prompt drawn larger.",
  intendedSizes: [{ width: 16, height: 16 }],
});
