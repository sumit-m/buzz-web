import { forwardRef } from "react";
import {
  defineIcon,
  type IconProps,
} from "../../src/shared/design-system/icons/createDecorativeIcon";

/** The board icon of the Channel Tasks plugin (sumit-m/buzz-tasks,
 * src/ui/icons.tsx), for the Plugins page. */
const BoardArtwork = forwardRef<SVGSVGElement, IconProps>(function BoardArtwork(
  { size = "1em", ...props },
  ref,
) {
  return (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="3" y="4" width="5" height="16" rx="1" />
      <rect x="11" y="4" width="5" height="7" rx="1" />
      <path d="M12 17l3 3l6 -6" />
    </svg>
  );
});

export const ChannelTasksIcon = defineIcon("custom", BoardArtwork, {
  meaning: "Channel Tasks",
  category: "Product mark",
  provenance: "Drawn for the Channel Tasks plugin: board lanes and a check.",
  intendedSizes: [{ width: 24, height: 24 }],
});
