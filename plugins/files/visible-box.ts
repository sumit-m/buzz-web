import { type RefObject, useLayoutEffect, useState } from "react";

/** Below what fills the pane, matching the page's padding. */
const BOTTOM_PADDING_PX = 24;

type Box = { height: number; width: number };

function scrollParent(element: HTMLElement): HTMLElement {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  }
  return document.documentElement;
}

/** The element's width, and the height from its top (scrolled to the top)
 * to the bottom of the pane that scrolls it. */
export function useVisibleBox(ref: RefObject<HTMLElement | null>) {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const pane = scrollParent(element);
    const measure = () => {
      const top =
        element.getBoundingClientRect().top -
        pane.getBoundingClientRect().top +
        pane.scrollTop;
      const width = Math.floor(element.clientWidth);
      const height = Math.max(
        160,
        Math.floor(pane.clientHeight - top - BOTTOM_PADDING_PX),
      );
      setBox((current) =>
        current?.width === width && current.height === height
          ? current
          : { height, width },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [ref]);
  return box;
}
