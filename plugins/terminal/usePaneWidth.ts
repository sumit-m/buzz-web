import { type RefObject, useLayoutEffect, useState } from "react";

const PANE = "[data-panel-dock]:not([hidden], [data-closing])";

/** The width of the page's side pane, which a centered terminal leaves in
 * view; 0 where the pane lies over the page (narrow windows) or is closed. */
export function usePaneWidth(
  root: RefObject<HTMLElement | null>,
  active: boolean,
) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const main = root.current?.parentElement;
    if (!active || !main) return;
    const measure = () => {
      const edge = main.getBoundingClientRect().right;
      const pane = [...main.querySelectorAll<HTMLElement>(PANE)].find(
        (one) =>
          one.offsetWidth > 0 &&
          getComputedStyle(one).position !== "absolute" &&
          Math.abs(one.getBoundingClientRect().right - edge) < 2,
      );
      setWidth(pane ? pane.offsetWidth : 0);
      for (const one of main.querySelectorAll(PANE)) sizes.observe(one);
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(main);
    const changes = new MutationObserver(measure);
    changes.observe(main, {
      subtree: true,
      childList: true,
      attributeFilter: ["hidden", "data-closing"],
    });
    measure();
    return () => {
      sizes.disconnect();
      changes.disconnect();
    };
  }, [active, root]);
  return width;
}
