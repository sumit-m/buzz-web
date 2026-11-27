/** Lucide icons (ISC, lucide-react 1.16.0) that 0.X's agent panel shows and
 * the design system has no match for: `shapes` (mage's Reference),
 * `speech` (imagine's Voice), `image-play` (imagine's First frame) and
 * `layers` (the image count). */
import { forwardRef, type ReactNode } from "react";
import {
  defineIcon,
  type IconProps,
} from "../../src/shared/design-system/icons/createDecorativeIcon";

function lucide(name: string, meaning: string, paths: ReactNode) {
  const Artwork = forwardRef<SVGSVGElement, IconProps>(function Artwork(
    { size = 24, color, stroke, title, ...props },
    ref,
  ) {
    return (
      // biome-ignore lint/a11y/noSvgWithoutTitle: the icon gateway supplies accessibility semantics.
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color ?? stroke ?? "currentColor"}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
      >
        {title ? <title>{title}</title> : null}
        {paths}
      </svg>
    );
  });
  return defineIcon("custom", Artwork, {
    meaning,
    category: "Agent panel",
    provenance: `Lucide ${name} (ISC), as 0.X's agent panel shows it`,
    intendedSizes: [
      { width: 16, height: 16 },
      { width: 24, height: 24 },
    ],
  });
}

export const ShapesIcon = lucide(
  "shapes",
  "Reference assets",
  <>
    <path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <circle cx="17.5" cy="17.5" r="3.5" />
  </>,
);

export const SpeechIcon = lucide(
  "speech",
  "Voices",
  <>
    <path d="M8.8 20v-4.1l1.9.2a2.3 2.3 0 0 0 2.164-2.1V8.3A5.37 5.37 0 0 0 2 8.25c0 2.8.656 3.054 1 4.55a5.77 5.77 0 0 1 .029 2.758L2 20" />
    <path d="M19.8 17.8a7.5 7.5 0 0 0 .003-10.603" />
    <path d="M17 15a3.5 3.5 0 0 0-.025-4.975" />
  </>,
);

export const ImagePlayIcon = lucide(
  "image-play",
  "First frame",
  <>
    <path d="M15 15.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997a1 1 0 0 1-1.517-.86z" />
    <path d="M21 12.17V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6" />
    <path d="m6 21 5-5" />
    <circle cx="9" cy="9" r="2" />
  </>,
);

export const LayersIcon = lucide(
  "layers",
  "Number of images",
  <>
    <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
    <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
    <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
  </>,
);
