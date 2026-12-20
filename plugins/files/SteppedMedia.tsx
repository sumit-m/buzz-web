/**
 * An image or video with Previous and Next over its left and right edges:
 * shown while the pointer is over it (always where nothing hovers), and on
 * the arrow keys unless a video player or a field has the focus.
 */
import { type ReactNode, useEffect } from "react";
import {
  CaretLeftIcon,
  CaretRightIcon,
} from "../../src/shared/design-system/icons";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import styles from "./Files.module.css";

export type MediaSteps = Readonly<{
  previous: (() => void) | null;
  next: (() => void) | null;
}>;

const KEEPS_ARROW_KEYS =
  'input, textarea, select, video, audio, [contenteditable], [role="dialog"], [role="menu"]';

export function SteppedMedia({
  children,
  steps: { previous, next },
}: {
  children: ReactNode;
  steps: MediaSteps;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.target instanceof Element &&
          event.target.closest(KEEPS_ARROW_KEYS))
      )
        return;
      const step =
        event.key === "ArrowLeft"
          ? previous
          : event.key === "ArrowRight"
            ? next
            : null;
      if (!step) return;
      event.preventDefault();
      step();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previous, next]);

  return (
    <div className={styles.mediaFrame}>
      {children}
      {previous ? (
        <span className={styles.mediaStep} data-side="previous">
          <IconButton
            aria-label="Previous"
            icon={<CaretLeftIcon aria-hidden="true" size={20} />}
            onClick={previous}
            shape="round"
            size="md"
            variant="media"
          />
        </span>
      ) : null}
      {next ? (
        <span className={styles.mediaStep} data-side="next">
          <IconButton
            aria-label="Next"
            icon={<CaretRightIcon aria-hidden="true" size={20} />}
            onClick={next}
            shape="round"
            size="md"
            variant="media"
          />
        </span>
      ) : null}
    </div>
  );
}
