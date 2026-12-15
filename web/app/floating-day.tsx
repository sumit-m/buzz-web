/** 0.X's pinned day (TimelineMessageList.tsx): while history scrolls, the
 * day of the topmost message floats 8px below the conversation's top edge in
 * the day divider's pill, and the next day's divider pushes it up and takes
 * its place; at the very top of the history it goes. Styled by
 * web/app/theme.css. */
import { type RefObject, useEffect, useRef, useState } from "react";
import { formatDayGroupLabel } from "../../src/shared/datetime";

const INSET = 8;
const PILL = "[data-day]";

function rowDay(row: Element): string | null {
  const time = row.querySelector("time[datetime]")?.getAttribute("datetime");
  const ms = time ? Date.parse(time) : Number.NaN;
  return Number.isNaN(ms) ? null : formatDayGroupLabel(ms / 1000);
}

/** The index of the first row whose bottom is below `line` (rows run top
 * to bottom), or the row count when none is. */
function firstBelow(rows: NodeListOf<Element>, line: number): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((rows[middle] as Element).getBoundingClientRect().bottom > line)
      high = middle;
    else low = middle + 1;
  }
  return low;
}

/** The pill of an in-flow divider: the label round the dated span. */
function pillOf(day: Element): HTMLElement | null {
  return day.parentElement;
}

export function FloatingDay({
  scroller,
}: {
  scroller: RefObject<HTMLElement | null>;
}) {
  const [label, setLabel] = useState<string | null>(null);
  const [top, setTop] = useState(INSET);
  const pill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const feed = scroller.current;
    if (!feed) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Every position is read before anything is written, so one scroll
      // frame lays the page out once.
      const line = feed.getBoundingClientRect().top + INSET;
      const height = pill.current?.offsetHeight ?? 0;
      const offsetTop = feed.offsetTop;
      const rows = feed.querySelectorAll("[data-message-id]");
      const index = firstBelow(rows, line + height);
      const row = rows[index];
      const own = row?.querySelector(PILL);
      // A day whose own divider is still below the line keeps the day before.
      const shown =
        own && (pillOf(own) ?? own).getBoundingClientRect().top > line
          ? index > 0
            ? rowDay(rows[index - 1] as Element)
            : null
          : row
            ? rowDay(row)
            : null;
      const days = [...feed.querySelectorAll(PILL)].flatMap((day) => {
        const own = pillOf(day);
        return own ? [{ day, own, box: own.getBoundingClientRect() }] : [];
      });
      const next = days.find(({ box }) => box.top > line);
      const shift = next
        ? Math.max(-height - INSET, Math.min(0, next.box.top - line - height))
        : 0;
      // At the top of the history it goes, as Jump to latest does at the end.
      setLabel(feed.scrollTop > 1 ? shown : null);
      setTop(offsetTop + INSET);
      if (pill.current) pill.current.style.translate = `0 ${shift}px`;
      // The in-flow pill under the floating one would show twice.
      for (const { day, own, box } of days)
        own.toggleAttribute(
          "data-under-floating-day",
          day.textContent === shown &&
            box.bottom > line &&
            box.top < line + height,
        );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    feed.addEventListener("scroll", schedule, { passive: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(feed);
    return () => {
      cancelAnimationFrame(frame);
      feed.removeEventListener("scroll", schedule);
      resize.disconnect();
    };
  }, [scroller]);
  return (
    <div
      className="zx-floating-day"
      aria-hidden="true"
      data-visible={label ? "" : undefined}
      style={{ top }}
    >
      <span className="zx-day-pill" ref={pill}>
        {label}
      </span>
    </div>
  );
}
