/** A preview's tab: the file's name is the tab's title and its toolbar sits at
 * the end of the tab row, so the file starts right under the tabs, edge to
 * edge. */
import {
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePanelTabTitle } from "../../src/features/panels/PanelWorkspace";
import { SmallFileIcon } from "../shared/FileIcon";
import { ToolbarSlot } from "./DocumentView";
import { useShowing } from "./shown";
import styles from "./Viewer.module.css";

/** The header of the pane showing `panel`'s tab, while that tab is the
 * selected one; null otherwise, or outside a tabbed pane. */
function useSelectedTabHeader(panel: HTMLElement | null) {
  const [header, setHeader] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const tabId = panel
      ?.closest('[role="tabpanel"]')
      ?.getAttribute("aria-labelledby");
    const tab = tabId ? document.getElementById(tabId) : null;
    const owner = tab?.closest<HTMLElement>("header");
    if (!tab || !owner) return;
    const selected = () => tab.getAttribute("aria-selected") === "true";
    const update = () => setHeader(selected() ? owner : null);
    update();
    const observer = new MutationObserver(update);
    observer.observe(tab, { attributeFilter: ["aria-selected"] });
    // The toolbar, drawn once the file is read, takes room from the tabs: the
    // selected one stays whole, with its close button.
    const item = tab.parentElement;
    const strip = item?.parentElement;
    const room =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            if (selected())
              item?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
          });
    if (strip) room?.observe(strip);
    return () => {
      observer.disconnect();
      room?.disconnect();
      setHeader(null);
    };
  }, [panel]);
  return header;
}

export function DocumentPanel({
  name,
  target,
  children,
}: {
  name: string;
  /** What opened it, for the card it was opened from. */
  target?: string | undefined;
  children: ReactNode;
}) {
  const icon = useMemo(() => <SmallFileIcon name={name} />, [name]);
  usePanelTabTitle(name, icon);
  const ref = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setPanel(ref.current), []);
  const header = useSelectedTabHeader(panel);
  useShowing(target, header !== null);
  return (
    <div
      className={styles.panel}
      data-preview-panel=""
      data-preview-shown={header ? "" : undefined}
      data-testid="viewer-panel"
      ref={ref}
    >
      <ToolbarSlot value={header}>{children}</ToolbarSlot>
    </div>
  );
}
