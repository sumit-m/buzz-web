/**
 * A folder as tiles (folders and other files as icon tiles, then its images
 * and videos in a masonry grid that keeps each one's shape, a video marked
 * with a play badge) or as a details list. Ported from 0.X's
 * `RepositoryFileTiles.tsx`; thumbnails are drawn in the browser as tiles
 * scroll near the view.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "../../src/shared/design-system/ui/Button";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import {
  ArrowDownIcon,
  ArrowsDownUpIcon,
  ArrowUpIcon,
  CheckIcon,
  FileCodeIcon,
  FileTextIcon,
  FolderSimpleIcon,
  ImageIcon,
  ListBulletsIcon,
  PlayFilledIcon,
  SquaresFourIcon,
  VideoCameraIcon,
} from "../../src/shared/design-system/icons/index";
import { blobUrl } from "./client";
import {
  type Entry,
  formatSize,
  imageMimeForPath,
  splitTileEntries,
  videoMimeForPath,
  type ViewMode,
} from "./paths";
import type { Repository } from "./relocate";
import { timeAgo } from "./RepoParts";
import {
  type Change,
  SORT_FIELDS,
  type Sort,
  type SortDirection,
} from "./sort";
import { type Thumbnail, thumbnail } from "./thumbnails";
import styles from "./Files.module.css";

export function ViewModeToggle({
  mode,
  onChange,
}: {
  mode: ViewMode;
  onChange(mode: ViewMode): void;
}) {
  const options = [
    { Icon: ListBulletsIcon, label: "Details", value: "details" },
    { Icon: SquaresFourIcon, label: "Tiles", value: "tiles" },
  ] as const;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a pair of toggle buttons, not a form fieldset
    <div aria-label="File view" className={styles.toggle} role="group">
      {options.map(({ Icon, label, value }) => (
        <button
          aria-label={label}
          aria-pressed={mode === value}
          className={styles.toggleButton}
          data-testid={`files-view-${value}`}
          key={value}
          onClick={() => onChange(value)}
          title={label}
          type="button"
        >
          <Icon size={14} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** The sort button beside the tiles/details toggle, from 0.X's
 * `RepositorySortMenu.tsx`. */
export function SortMenu({
  onChange,
  sort,
}: {
  onChange(sort: Sort): void;
  sort: Sort;
}) {
  const [open, setOpen] = useState(false);
  const current =
    SORT_FIELDS.find((option) => option.field === sort.field) ?? SORT_FIELDS[0];
  if (!current) return null;
  const [ascending, descending] = current.directions;
  const Direction = sort.direction === "asc" ? ArrowUpIcon : ArrowDownIcon;
  const row = (
    selected: boolean,
    label: string,
    pick: () => void,
    testId?: string,
  ) => (
    <button
      aria-pressed={selected}
      className={styles.menuRow}
      data-testid={testId}
      key={label}
      onClick={() => {
        pick();
        setOpen(false);
      }}
      type="button"
    >
      <span className={styles.menuCheck}>
        {selected ? <CheckIcon size={14} aria-hidden="true" /> : null}
      </span>
      <span className="text-body">{label}</span>
    </button>
  );
  const direction = (value: SortDirection, label: string) =>
    row(sort.direction === value, label, () =>
      onChange({ ...sort, direction: value }),
    );
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline-subtle"
            size="sm"
            aria-label={`Sort by ${current.label}, ${sort.direction === "asc" ? ascending : descending}`}
            data-testid="files-sort"
          >
            <ArrowsDownUpIcon size={14} aria-hidden="true" />
            {current.label}
            <Direction size={12} aria-hidden="true" />
          </Button>
        }
      />
      <PopoverPopup side="bottom" align="end" sideOffset={6}>
        <p className={`text-caption ${styles.where}`}>Sort by</p>
        <div className={styles.menu}>
          {SORT_FIELDS.map((option) =>
            row(
              option.field === sort.field,
              option.label,
              () =>
                onChange({
                  field: option.field,
                  direction:
                    option.field === sort.field
                      ? sort.direction
                      : option.initial,
                }),
              `files-sort-${option.field}`,
            ),
          )}
          <hr className={styles.menuRule} />
          {direction("asc", ascending ?? "")}
          {direction("desc", descending ?? "")}
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}

/** The kind of entry, for its icon and 0.X's tint in the details. */
function entryKind(entry: Entry) {
  if (entry.type === "directory") return "folder";
  if (videoMimeForPath(entry.name)) return "video";
  if (imageMimeForPath(entry.name)) return "image";
  if (/\.(json|js|ts|tsx|html|css|md|ya?ml|toml|py|sh)$/i.test(entry.name))
    return "code";
  return "file";
}

function EntryIcon({ entry, size = 18 }: { entry: Entry; size?: number }) {
  switch (entryKind(entry)) {
    case "folder":
      return <FolderSimpleIcon size={size} aria-hidden="true" />;
    case "video":
      return <VideoCameraIcon size={size} aria-hidden="true" />;
    case "image":
      return <ImageIcon size={size} aria-hidden="true" />;
    case "code":
      return <FileCodeIcon size={size} aria-hidden="true" />;
    default:
      return <FileTextIcon size={size} aria-hidden="true" />;
  }
}

const entryDetail = (entry: Entry) =>
  entry.type === "directory"
    ? `${entry.count ?? 0} ${entry.count === 1 ? "file" : "files"}`
    : entry.file
      ? formatSize(entry.file.size)
      : "";

/** A folder or a file with no picture, as the chat's HTML attachment card
 * (plugins/viewer DocumentCard): icon, name, then size or file count. */
function IconTile({
  entry,
  onOpen,
}: {
  entry: Entry;
  onOpen(entry: Entry): void;
}) {
  return (
    <button
      aria-label={`Open ${entry.type === "directory" ? "folder" : "file"} ${entry.name}`}
      className={styles.iconTile}
      data-testid="files-icon-tile"
      onClick={() => onOpen(entry)}
      type="button"
    >
      <span className={styles.iconTileIcon}>
        <EntryIcon entry={entry} />
      </span>
      <span className={styles.iconTileText}>
        <span className={`${styles.iconTileName} ${styles.truncate}`}>
          {entry.name}
        </span>
        <span className={styles.iconTileDetail}>{entryDetail(entry)}</span>
      </span>
    </button>
  );
}

/** The thumbnail once the tile scrolls near the view. */
function useThumbnail(repository: Repository, entry: Entry) {
  const ref = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<Thumbnail | null | undefined>();
  const file = entry.file;
  useEffect(() => {
    const element = ref.current;
    if (!element || !file) return;
    let live = true;
    const video = videoMimeForPath(entry.name);
    const observer = new IntersectionObserver(
      (seen) => {
        if (!seen.some((item) => item.isIntersecting)) return;
        observer.disconnect();
        const type = video ?? imageMimeForPath(entry.name) ?? "image/png";
        void thumbnail(
          file.hash,
          blobUrl(repository, file, type),
          video ? "video" : "image",
        ).then((made) => live && setState(made));
      },
      { rootMargin: "800px" },
    );
    observer.observe(element);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [repository, entry.name, file]);
  return { ref, state };
}

function ImageTile({
  entry,
  onOpen,
  repository,
}: {
  entry: Entry;
  onOpen(entry: Entry): void;
  repository: Repository;
}) {
  const { ref, state } = useThumbnail(repository, entry);
  const aspectRatio =
    state && state.width > 0 ? `${state.width} / ${state.height}` : "1 / 1";
  return (
    <button
      aria-label={`Open file ${entry.name}`}
      className={styles.imageTile}
      data-testid="files-image-tile"
      data-state={state === undefined ? "loading" : state ? "ready" : "failed"}
      onClick={() => onOpen(entry)}
      ref={ref}
      style={{ aspectRatio }}
      type="button"
    >
      {state ? (
        <img alt={entry.name} className={styles.thumb} src={state.src} />
      ) : state === null ? (
        <span className={styles.unpreviewable}>
          <EntryIcon entry={entry} />
        </span>
      ) : (
        <span className={styles.placeholder} />
      )}
      {videoMimeForPath(entry.name) ? (
        <span className={styles.playBadge} data-testid="files-video-badge">
          <PlayFilledIcon size={12} aria-hidden="true" />
        </span>
      ) : null}
      <span className={styles.caption}>
        <span className={`text-caption ${styles.truncate}`}>{entry.name}</span>
      </span>
    </button>
  );
}

export function FolderTiles({
  entries,
  onOpen,
  repository,
}: {
  entries: readonly Entry[];
  onOpen(entry: Entry): void;
  repository: Repository;
}) {
  const { images, others } = splitTileEntries(entries);
  return (
    <div className={styles.tiles} data-testid="files-tiles">
      {others.length ? (
        <div className={styles.iconGrid}>
          {others.map((entry) => (
            <IconTile entry={entry} key={entry.path} onOpen={onOpen} />
          ))}
        </div>
      ) : null}
      {images.length ? (
        <div className={styles.masonry}>
          {images.map((entry) => (
            <ImageTile
              entry={entry}
              key={entry.path}
              onOpen={onOpen}
              repository={repository}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** 0.X's details: a tinted icon, the name, the latest commit's subject and
 * author, the size, and when it changed. */
export function FolderDetails({
  changes,
  entries,
  onOpen,
}: {
  changes: ReadonlyMap<string, Change> | undefined;
  entries: readonly Entry[];
  onOpen(entry: Entry): void;
}) {
  return (
    <ul className={styles.details} data-testid="files-details">
      {entries.map((entry) => {
        const change = changes?.get(entry.path);
        return (
          <li key={entry.path}>
            <button
              className={styles.detailRow}
              onClick={() => onOpen(entry)}
              type="button"
            >
              <span className={styles.detailIcon} data-kind={entryKind(entry)}>
                <EntryIcon entry={entry} size={14} />
              </span>
              <span className={`${styles.detailName} ${styles.truncate}`}>
                {entry.name}
              </span>
              <span className={`${styles.detailCommit} ${styles.truncate}`}>
                {change
                  ? `${change.subject}${change.author ? ` · ${change.author}` : ""}`
                  : ""}
              </span>
              <span className={styles.detailSize}>
                {entry.file ? formatSize(entry.file.size) : ""}
              </span>
              <span className={styles.detailTime}>
                {change ? timeAgo(change.at) : ""}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
