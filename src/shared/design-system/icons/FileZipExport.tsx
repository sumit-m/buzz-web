// LOCAL DIVERGENCE (buzz-web): the archive Extract actions (plugins/files).
import { forwardRef } from "react";
import type { IconProps } from "./createDecorativeIcon";

/** Tabler File Zip with File Export's arrow; the file's edge stops above it. */
export const FileZipExportArtwork = forwardRef<SVGSVGElement, IconProps>(
  function FileZipExportArtwork({ size = "1em", ...props }, ref) {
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
        <path d="M6 20.735a2 2 0 0 1 -1 -1.735v-14a2 2 0 0 1 2 -2h7l5 5v5" />
        <path d="M11 17a2 2 0 0 1 2 2v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-2a2 2 0 0 1 2 -2" />
        <path d="M11 5h-1M13 7h-1M11 9h-1M13 11h-1M11 13h-1M13 15h-1" />
        <path d="M15 19h6M18 16l3 3l-3 3" />
      </svg>
    );
  },
);
