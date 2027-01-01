import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ActivityIcon,
  ArrowsOutIcon,
  CaretDownIcon,
  EraserIcon,
  SidebarBottomIcon,
} from "../../src/shared/design-system/icons";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { TerminalIcon } from "../../web/app/terminal-icon";
import { CommandLine, type CommandLineHandle } from "./CommandLine";
import { Output } from "./Output";
import { clear, snapshot, subscribe } from "./session";
import type { Channel } from "./suggest";
import styles from "./Terminal.module.css";
import { usePaneWidth } from "./usePaneWidth";
import { MIN_HEIGHT, view } from "./view";

/** How far from the end still counts as reading the end. */
const NEAR_END = 24;
const HEIGHT_STEP = 24;

export function Drawer({
  name,
  channel,
  channels,
  toggleKeys,
  onHide,
}: {
  /** Whom the commands run as. */
  name: string | undefined;
  channel: string | undefined;
  channels: readonly Channel[];
  toggleKeys: string;
  onHide(): void;
}) {
  const { place, height, trace } = useSyncExternalStore(
    view.subscribe,
    view.snapshot,
  );
  const { entries, running } = useSyncExternalStore(subscribe, snapshot);
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const line = useRef<CommandLineHandle>(null);
  const atEnd = useRef(true);
  const [columns, setColumns] = useState(100);
  const centered = place === "center";
  const paneWidth = usePaneWidth(root, centered);

  const keepEnd = useCallback(() => {
    if (body.current && atEnd.current)
      body.current.scrollTop = body.current.scrollHeight;
  }, []);
  const newest = entries.at(-1)?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: A new command is always shown, wherever one had scrolled to.
  useLayoutEffect(() => {
    atEnd.current = true;
  }, [newest]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: New output moves the end.
  useLayoutEffect(keepEnd, [entries, trace, columns, place]);
  useEffect(() => line.current?.focus(), []);
  useEffect(() => {
    const element = body.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const probe = element.querySelector(`.${styles.ruler}`);
      const letter = (probe?.getBoundingClientRect().width ?? 0) / 10;
      const style = getComputedStyle(element);
      const room =
        element.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      if (letter) setColumns(Math.max(20, Math.floor(room / letter)));
      keepEnd();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [keepEnd]);

  const move = (next: "bottom" | "center") => view.change({ place: next });
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey)
      return;
    if (event.key === "ArrowUp") move("center");
    else if (event.key === "ArrowDown") move("bottom");
    else return;
    event.preventDefault();
  };
  const resize = (next: number) => {
    const room = root.current?.parentElement?.clientHeight ?? 800;
    view.change({
      height: Math.round(Math.max(MIN_HEIGHT, Math.min(next, room * 0.8))),
    });
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const from = event.clientY + (root.current?.offsetHeight ?? height);
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const onMove = (moved: globalThis.PointerEvent) =>
      resize(from - moved.clientY);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener(
      "lostpointercapture",
      () => handle.removeEventListener("pointermove", onMove),
      { once: true },
    );
  };

  return (
    // `xterm` keeps the app's own shortcuts away from a terminal's keys
    // (`inTerminal`, src/bundled/channels/conversation-rows.ts).
    <section
      ref={root}
      aria-label="Terminal"
      className={`${styles.drawer} xterm`}
      data-shell-drawer={place}
      data-beside-pane={paneWidth > 0 || undefined}
      style={
        centered ? { insetInlineEnd: paneWidth } : { height: `${height}px` }
      }
      onKeyDown={onKeyDown}
    >
      {!centered && (
        // biome-ignore lint/a11y/useSemanticElements: A rule can't be dragged or focused.
        <div
          className={styles.handle}
          role="separator"
          tabIndex={0}
          aria-label="Terminal height"
          aria-orientation="horizontal"
          aria-valuenow={height}
          aria-valuemin={MIN_HEIGHT}
          onPointerDown={drag}
          onKeyDown={(event) => {
            if (event.altKey || event.shiftKey) return;
            if (event.key === "ArrowUp") resize(height + HEIGHT_STEP);
            else if (event.key === "ArrowDown") resize(height - HEIGHT_STEP);
            else return;
            event.preventDefault();
          }}
        />
      )}
      <header className={styles.header}>
        <TerminalIcon size={16} aria-hidden="true" />
        <h2>Terminal</h2>
        {name && <span className={styles.name}>as {name}</span>}
        <IconButton
          aria-label="Show signatures and run time"
          aria-pressed={trace}
          variant={trace ? "inset" : "ghost"}
          title={
            trace
              ? "Hide signatures and run time"
              : "Show signatures and run time"
          }
          icon={<ActivityIcon size={16} />}
          onClick={() => view.change({ trace: !trace })}
        />
        <IconButton
          aria-label="Clear"
          title="Clear"
          icon={<EraserIcon size={16} />}
          onClick={() => {
            clear();
            line.current?.focus();
          }}
        />
        <IconButton
          aria-label={centered ? "Move to bottom" : "Move to center"}
          title={
            centered
              ? "Move to bottom (Alt+Shift+↓)"
              : "Move to center (Alt+Shift+↑)"
          }
          icon={
            centered ? (
              <SidebarBottomIcon size={16} />
            ) : (
              <ArrowsOutIcon size={16} />
            )
          }
          onClick={() => {
            move(centered ? "bottom" : "center");
            line.current?.focus();
          }}
        />
        <IconButton
          aria-label="Hide terminal"
          title={`Hide terminal (${toggleKeys})`}
          icon={<CaretDownIcon size={16} />}
          onClick={onHide}
        />
      </header>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: The line inside has the keys; a click anywhere goes to it. */}
      <div
        ref={body}
        className={styles.body}
        onScroll={({ currentTarget: el }) => {
          atEnd.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
        }}
        onClick={(event) => {
          const onControl = (event.target as Element).closest(
            "button, textarea",
          );
          if (!onControl && getSelection()?.isCollapsed) line.current?.focus();
        }}
      >
        <span className={styles.ruler} aria-hidden="true">
          0000000000
        </span>
        <p className={styles.hint}>Tab completes, ↑ goes back, Ctrl+C stops.</p>
        <div role="log" aria-label="Output">
          {entries.map((entry) => (
            <Output
              key={entry.id}
              entry={entry}
              columns={columns}
              trace={trace}
            />
          ))}
        </div>
        <CommandLine
          ref={line}
          running={running}
          channel={channel}
          channels={channels}
          onChange={() => {
            atEnd.current = true;
            keepEnd();
          }}
        />
      </div>
    </section>
  );
}
