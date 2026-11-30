/**
 * A generated image's or video's info: the prompt (assets it names above it,
 * `@handles` highlighted) with Copy Prompt, Edit and Regenerate, the
 * sidecar's fields, and the sources an edit started from. Ported from 0.X's
 * `ImageInfoSidebar.tsx`.
 */
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowClockwiseIcon,
  CopyIcon,
  DownloadIcon,
  GlobeIcon,
  PencilSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { AssetRow } from "../composer/Assets";
import {
  type AssetEntry,
  type AssetIndex,
  findHandles,
  IMAGES_CONTROL,
  uniqueHandles,
} from "../composer/handles";
import { type ImageSidecar, linkExpiry, publicLink } from "./sidecar";
import styles from "./Media.module.css";

type Names = readonly string[];

function Highlighted({
  index,
  skip,
  text,
}: {
  index: AssetIndex;
  skip: Names;
  text: string;
}) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const span of findHandles(text, skip)) {
    parts.push(text.slice(at, span.start));
    parts.push(
      <span
        className={
          index.has(span.handle.toLowerCase()) ? styles.known : styles.unknown
        }
        key={span.start}
      >
        {text.slice(span.start, span.end)}
      </span>,
    );
    at = span.end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

/** The assets the prompt names, by menu, then handles nobody lists. Image
 * references are left out: the sources show below. */
function PromptAssets({
  index,
  prompt,
  skip,
}: {
  index: AssetIndex;
  prompt: string;
  skip: Names;
}) {
  const groups = new Map<string, { label: string; entries: AssetEntry[] }>();
  const missing: string[] = [];
  for (const handle of uniqueHandles(findHandles(prompt, skip))) {
    const entry = index.get(handle.toLowerCase());
    if (!entry) {
      missing.push(handle);
      continue;
    }
    if (entry.control === IMAGES_CONTROL) continue;
    const group = groups.get(entry.control.id) ?? {
      label: entry.control.label,
      entries: [],
    };
    group.entries.push(entry);
    groups.set(entry.control.id, group);
  }
  if (!groups.size && !missing.length) return null;
  return (
    <div className={styles.assets} data-testid="media-info-assets">
      {[...groups.entries()].map(([id, group]) => (
        <div className={styles.assetGroup} key={id}>
          <p className={`text-caption ${styles.label}`}>{group.label}</p>
          {group.entries.map((entry) => (
            <AssetRow key={entry.option.value} option={entry.option} />
          ))}
        </div>
      ))}
      {missing.length ? (
        <div className={styles.assetGroup}>
          <p className={`text-caption ${styles.label}`}>Not found</p>
          <p className={`text-body ${styles.unknown}`}>
            {missing.map((handle) => `@${handle}`).join("  ")}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** The prompt clamped to 5 lines, or expanded and scrolling past 15. */
function Prompt({
  index,
  prompt,
  skip,
}: {
  index: AssetIndex;
  prompt: string;
  skip: Names;
}) {
  const text = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const element = text.current;
    if (!element || expanded) return;
    element.scrollTop = 0;
    const measure = () =>
      setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded]);
  return (
    <div className={styles.promptBlock}>
      <p
        className={`text-body ${styles.prompt} ${expanded ? styles.expanded : styles.clamped}`}
        data-testid="media-info-prompt"
        ref={text}
      >
        <Highlighted index={index} skip={skip} text={prompt} />
      </p>
      {overflows || expanded ? (
        <Button
          variant="link"
          size="text"
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Hide" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}

function sourcesLabel(
  sources: readonly { m?: string }[],
  frame: string | null,
) {
  if (sources.every((source) => source.m?.startsWith("video/"))) return "Video";
  if (sources.length === 1) return frame === "1" ? "First frame" : "Image";
  return "Images";
}

/** Saves the file at `url` as `name`; a page it can't read opens instead. */
async function saveFile(url: string, name: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const href = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = href;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

export type SidebarActions = Readonly<{
  /** The image or video itself. */
  download?: Readonly<{ url: string; name: string }> | undefined;
  edit?: (() => void) | undefined;
  regenerate?: (() => void) | undefined;
  busy: boolean;
  /** Why the last action didn't go through. */
  notice: string | null;
}>;

export function Sidebar({
  actions,
  agents,
  index,
  media,
  sidecar,
}: {
  actions: SidebarActions;
  /** Agents' names: a mention, never an asset. */
  agents: Names;
  index: AssetIndex;
  /** Resolves a relay media URL for display. */
  media(url: string): string | undefined;
  sidecar: ImageSidecar;
}) {
  const { prompt } = sidecar;
  const sources = sidecar.origin?.sources ?? [];
  const [copied, setCopied] = useState(false);
  const link = publicLink(sidecar.values);
  // Hidden at the moment it expires, for a page left open.
  const [, expired] = useState(0);
  const expiry = linkExpiry(sidecar.values)?.getTime();
  useEffect(() => {
    if (!expiry) return;
    const left = expiry - Date.now();
    // setTimeout can't wait past ~24.8 days; a later expiry waits for a reload.
    if (left <= 0 || left > 2 ** 31 - 1) return;
    const timer = setTimeout(() => expired((n) => n + 1), left + 1000);
    return () => clearTimeout(timer);
  }, [expiry]);
  return (
    <aside className={styles.sidebar} data-testid="media-info">
      {prompt ? (
        <div className={styles.card}>
          <PromptAssets index={index} prompt={prompt} skip={agents} />
          <Prompt index={index} prompt={prompt} skip={agents} />
          <div className={styles.actions}>
            <Button
              variant="outline-subtle"
              size="sm"
              onClick={() =>
                void navigator.clipboard.writeText(prompt).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              <CopyIcon size={16} aria-hidden="true" />
              {copied ? "Copied" : "Copy Prompt"}
            </Button>
            {actions.edit ? (
              <Button
                variant="outline-subtle"
                size="sm"
                data-testid="media-info-edit"
                onClick={actions.edit}
              >
                <PencilSimpleIcon size={16} aria-hidden="true" />
                Edit
              </Button>
            ) : null}
            {actions.regenerate ? (
              <Button
                variant="outline-subtle"
                size="sm"
                shape="icon"
                aria-label="Regenerate"
                title="Regenerate"
                data-testid="media-info-regenerate"
                loading={actions.busy}
                disabled={actions.busy}
                onClick={actions.regenerate}
              >
                <ArrowClockwiseIcon size={16} aria-hidden="true" />
              </Button>
            ) : null}
            {actions.download ? (
              <Button
                variant="outline-subtle"
                size="sm"
                shape="icon"
                aria-label="Download"
                title="Download"
                data-testid="media-info-download"
                onClick={() => {
                  const { url, name } = actions.download ?? {};
                  if (url && name) void saveFile(url, name);
                }}
              >
                <DownloadIcon size={16} aria-hidden="true" />
              </Button>
            ) : null}
            {link ? (
              <span className={styles.endAction}>
                <Button
                  variant="outline-subtle"
                  size="sm"
                  shape="icon"
                  aria-label={link.title}
                  title={link.title}
                  data-testid="media-info-open-link"
                  onClick={() => {
                    window.open(link.href, "_blank", "noopener");
                  }}
                >
                  <GlobeIcon size={16} aria-hidden="true" />
                </Button>
              </span>
            ) : null}
          </div>
          {actions.notice ? (
            <p className={`text-caption ${styles.notice}`} role="status">
              {actions.notice}
            </p>
          ) : null}
        </div>
      ) : null}
      {sidecar.fields.length ? (
        <dl className={styles.fields}>
          {sidecar.fields.map((field) => (
            <div className={styles.field} key={field.label}>
              <dt className={`text-caption ${styles.label}`}>{field.label}</dt>
              <dd className="text-body" title={field.value}>
                {field.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {sources.length ? (
        <dl className={styles.sourceList}>
          <dt className={`text-caption ${styles.label}`}>
            {sourcesLabel(sources, sidecar.origin?.frame ?? null)}
          </dt>
          <dd className={styles.sources}>
            {sources.map((source, at) => {
              const url = media(source.url);
              const single = sources.length === 1;
              const className = `${styles.source} ${single ? styles.single : ""}`;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed, ordered list that may repeat an upload
                <figure className={styles.figure} key={at}>
                  {source.m?.startsWith("video/") ? (
                    <video
                      className={className}
                      muted
                      preload="metadata"
                      src={url}
                    />
                  ) : (
                    <img
                      alt={`Source ${at + 1}`}
                      className={className}
                      loading="lazy"
                      src={url}
                    />
                  )}
                  {!single ? (
                    <figcaption className={`text-caption ${styles.label}`}>
                      Image {at + 1}
                      {sidecar.origin?.frame === String(at + 1)
                        ? " · first frame"
                        : ""}
                    </figcaption>
                  ) : null}
                </figure>
              );
            })}
          </dd>
        </dl>
      ) : null}
    </aside>
  );
}
