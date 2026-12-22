/**
 * A folder as tiles (folders and other files as icon tiles, then its images
 * and videos in a masonry grid that keeps each one's shape, a video marked
 * with a play badge) or as a details list. Ported from 0.X's
 * `RepositoryFileTiles.tsx`; thumbnails are drawn in the browser as tiles
 * scroll near the view.
 */
import {
  type DragEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "../../src/shared/design-system/ui/Button";
import {
  ContextMenuRoot,
  ContextMenuTrigger,
  MenuPopup,
} from "../../src/shared/design-system/ui/Menu";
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
  FileZipIcon,
  FolderSimpleIcon,
  ImageIcon,
  ListBulletsIcon,
  PlayFilledIcon,
  SquaresFourIcon,
  VideoCameraIcon,
} from "../../src/shared/design-system/icons/index";
import {
  type Entry,
  formatSize,
  imageMimeForPath,
  type RepoFile,
  splitTileEntries,
  videoMimeForPath,
  type ViewMode,
} from "./paths";
import { timeAgo } from "./RepoParts";
import {
  type Change,
  SORT_FIELDS,
  type Sort,
  type SortDirection,
} from "./sort";
import { type Thumbnail, thumbnail } from "./thumbnails";
import styles from "./Files.module.css";
import { SegmentedToggle } from "../shared/SegmentedToggle";

export function ViewModeToggle({
  mode,
  onChange,
}: {
  mode: ViewMode;
  onChange(mode: ViewMode): void;
}) {
  return (
    <SegmentedToggle
      label="File view"
      onChange={onChange}
      options={[
        {
          icon: <ListBulletsIcon size={14} aria-hidden="true" />,
          label: "Details",
          testId: "files-view-details",
          value: "details",
        },
        {
          icon: <SquaresFourIcon size={14} aria-hidden="true" />,
          label: "Tiles",
          testId: "files-view-tiles",
          value: "tiles",
        },
      ]}
      value={mode}
    />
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
          <hr className={`buzz-menu-separator ${styles.menuRule}`} />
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
  if (
    /\.(zip|tar|tgz|gz|7z|rar|xz|bz2|tbz2?|txz|zst|tzst|lz4|iso|cab|cpio|lzh|lha)$/i.test(
      entry.name,
    )
  )
    return "archive";
  return "file";
}

export function EntryIcon({
  entry,
  size = 18,
}: {
  entry: Entry;
  size?: number;
}) {
  switch (entryKind(entry)) {
    case "folder":
      return <FolderSimpleIcon size={size} aria-hidden="true" />;
    case "video":
      return <VideoCameraIcon size={size} aria-hidden="true" />;
    case "image":
      return <ImageIcon size={size} aria-hidden="true" />;
    case "code":
      return <FileCodeIcon size={size} aria-hidden="true" />;
    case "archive":
      return <FileZipIcon size={size} aria-hidden="true" />;
    default:
      return <FileTextIcon size={size} aria-hidden="true" />;
  }
}

/** A file's size and when it changed; a folder's count, which leaves out
 * the sidecars tiles hide. */
function entryDetail(entry: Entry, change: Change | undefined) {
  if (entry.type !== "directory")
    return [
      entry.file ? formatSize(entry.file.size) : "",
      change?.at ? timeAgo(change.at) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const count = entry.tileCount ?? entry.count ?? 0;
  return `${count} ${count === 1 ? "item" : "items"}`;
}

/** Where a file's bytes are read from, for its thumbnail. */
export type ThumbnailUrl = (file: RepoFile, type: string) => string;

/** What a Folder adds to each item: its right-click menu, and moving by
 * dragging one onto a folder (the dragged item's path in DRAG_TYPE). */
export type ItemExtras = {
  /** The item's menu entries, opened by a right click or the menu key.
   * `afterClose` runs a choice once the menu has closed: one that replaces
   * the item, as Rename does, would otherwise lose its focus to the menu's
   * return of it. */
  menu?:
    | ((entry: Entry, afterClose: (choice: () => void) => void) => ReactNode)
    | undefined;
  /** In place of the item's name while it's being renamed. */
  nameField?: ((entry: Entry) => ReactNode) | undefined;
  onDropOn?: ((folder: Entry, dragged: string) => void) | undefined;
};

const DRAG_TYPE = "application/x-buzz-folder-item";

function dragProps(entry: Entry, extras: ItemExtras) {
  if (!extras.onDropOn) return {};
  const drop = extras.onDropOn;
  const target = entry.type === "directory";
  return {
    draggable: true,
    onDragStart: (event: DragEvent) =>
      event.dataTransfer.setData(DRAG_TYPE, entry.path),
    ...(target
      ? {
          onDragOver: (event: DragEvent) => {
            if (event.dataTransfer.types.includes(DRAG_TYPE))
              event.preventDefault();
          },
          onDrop: (event: DragEvent) => {
            const dragged = event.dataTransfer.getData(DRAG_TYPE);
            if (!dragged || dragged === entry.path) return;
            event.preventDefault();
            event.stopPropagation();
            drop(entry, dragged);
          },
        }
      : {}),
  };
}

/** An item with its right-click menu: a right click opens it at the
 * pointer, the menu key or Shift+F10 at the item. */
function WithMenu({
  children,
  entry,
  menu,
  render,
}: {
  children: ReactNode;
  entry: Entry;
  menu: NonNullable<ItemExtras["menu"]>;
  render: ReactElement;
}) {
  const chosen = useRef<() => void>(undefined);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement>();
  return (
    <ContextMenuRoot open={open} onOpenChange={setOpen}>
      <ContextMenuTrigger
        render={render}
        onContextMenu={() => setAnchor(undefined)}
        onKeyDown={(event) => {
          if (
            event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10")
          ) {
            event.preventDefault();
            setAnchor(event.target as HTMLElement);
            setOpen(true);
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      <MenuPopup
        aria-label={`Actions for ${entry.name}`}
        size="compact"
        anchor={anchor}
        // Asked as the closed menu gives focus back, the last it does.
        finalFocus={() => {
          const choice = chosen.current;
          chosen.current = undefined;
          choice?.();
          return !choice;
        }}
      >
        {menu(entry, (choice) => {
          chosen.current = choice;
        })}
      </MenuPopup>
    </ContextMenuRoot>
  );
}

/** A tile with its menu and drag-to-move, when the browser gives them. */
function Item({
  children,
  entry,
  extras,
}: {
  children: ReactNode;
  entry: Entry;
  extras: ItemExtras;
}) {
  if (extras.nameField?.(entry))
    return <div className={styles.folderItem}>{children}</div>;
  if (!extras.menu && !extras.onDropOn) return <>{children}</>;
  const wrapper = (
    <div className={styles.folderItem} {...dragProps(entry, extras)} />
  );
  return extras.menu ? (
    <WithMenu entry={entry} menu={extras.menu} render={wrapper}>
      {children}
    </WithMenu>
  ) : (
    <div className={styles.folderItem} {...dragProps(entry, extras)}>
      {children}
    </div>
  );
}

/** A folder or a file with no picture, as the chat's HTML attachment card
 * (plugins/viewer DocumentCard): an icon tinted by kind as the details'
 * are, the name, then the item count or the size and last change. */
function IconTile({
  change,
  entry,
  nameField,
  onOpen,
}: {
  change: Change | undefined;
  entry: Entry;
  nameField: ReactNode;
  onOpen(entry: Entry): void;
}) {
  const content = (
    <>
      <span className={styles.iconTileIcon} data-kind={entryKind(entry)}>
        <EntryIcon entry={entry} />
      </span>
      <span className={styles.iconTileText}>
        {nameField || (
          <span
            className={`${styles.iconTileName} ${styles.truncate}`}
            title={entry.name}
          >
            {entry.name}
          </span>
        )}
        <span className={`${styles.iconTileDetail} ${styles.truncate}`}>
          {entryDetail(entry, change)}
        </span>
      </span>
    </>
  );
  if (nameField) return <div className={styles.iconTile}>{content}</div>;
  return (
    <button
      aria-label={`Open ${entry.type === "directory" ? "folder" : "file"} ${entry.name}`}
      className={styles.iconTile}
      data-testid="files-icon-tile"
      onClick={() => onOpen(entry)}
      type="button"
    >
      {content}
    </button>
  );
}

/** The thumbnail once the tile scrolls near the view. */
function useThumbnail(thumbnailUrl: ThumbnailUrl, entry: Entry) {
  const ref = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<Thumbnail | null | undefined>();
  const latest = useRef({ thumbnailUrl, file: entry.file });
  latest.current = { thumbnailUrl, file: entry.file };
  const hash = entry.file?.hash;
  useEffect(() => {
    const element = ref.current;
    if (!element || !hash) return;
    let live = true;
    const video = videoMimeForPath(entry.name);
    const observer = new IntersectionObserver(
      (seen) => {
        const { thumbnailUrl, file } = latest.current;
        if (!file || !seen.some((item) => item.isIntersecting)) return;
        observer.disconnect();
        const type = video ?? imageMimeForPath(entry.name) ?? "image/png";
        void thumbnail(
          hash,
          thumbnailUrl(file, type),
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
  }, [entry.name, hash]);
  return { ref, state };
}

function ImageTile({
  entry,
  nameField,
  onOpen,
  thumbnailUrl,
}: {
  entry: Entry;
  nameField: ReactNode;
  onOpen(entry: Entry): void;
  thumbnailUrl: ThumbnailUrl;
}) {
  const { ref, state } = useThumbnail(thumbnailUrl, entry);
  const aspectRatio =
    state && state.width > 0 ? `${state.width} / ${state.height}` : "1 / 1";
  const tile = (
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
  return (
    <>
      {tile}
      {nameField ? <span className={styles.imageName}>{nameField}</span> : null}
    </>
  );
}

export function FolderTiles({
  changes,
  entries,
  onOpen,
  thumbnailUrl,
  ...extras
}: {
  changes: ReadonlyMap<string, Change> | undefined;
  entries: readonly Entry[];
  onOpen(entry: Entry): void;
  thumbnailUrl: ThumbnailUrl;
} & ItemExtras) {
  const { images, others } = splitTileEntries(entries);
  return (
    <div className={styles.tiles} data-testid="files-tiles">
      {others.length ? (
        <div className={styles.iconGrid}>
          {others.map((entry) => (
            <Item entry={entry} extras={extras} key={entry.path}>
              <IconTile
                change={changes?.get(entry.path)}
                entry={entry}
                nameField={extras.nameField?.(entry)}
                onOpen={onOpen}
              />
            </Item>
          ))}
        </div>
      ) : null}
      {images.length ? (
        <div className={styles.masonry}>
          {images.map((entry) => (
            <Item entry={entry} extras={extras} key={entry.path}>
              <ImageTile
                entry={entry}
                nameField={extras.nameField?.(entry)}
                onOpen={onOpen}
                thumbnailUrl={thumbnailUrl}
              />
            </Item>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DetailCells({
  change,
  entry,
  nameField,
}: {
  change: Change | undefined;
  entry: Entry;
  nameField?: ReactNode;
}) {
  return (
    <>
      <span className={styles.detailIcon} data-kind={entryKind(entry)}>
        <EntryIcon entry={entry} size={14} />
      </span>
      {nameField || (
        <span className={`${styles.detailName} ${styles.truncate}`}>
          {entry.name}
        </span>
      )}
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
    </>
  );
}

function DetailRow({
  change,
  entry,
  onOpen,
}: {
  change: Change | undefined;
  entry: Entry;
  onOpen(entry: Entry): void;
}) {
  return (
    <button
      className={styles.detailRow}
      onClick={() => onOpen(entry)}
      type="button"
    >
      <DetailCells change={change} entry={entry} />
    </button>
  );
}

/** 0.X's details: a tinted icon, the name, the latest commit's subject and
 * author, the size, and when it changed. */
export function FolderDetails({
  changes,
  entries,
  onOpen,
  ...extras
}: {
  changes: ReadonlyMap<string, Change> | undefined;
  entries: readonly Entry[];
  onOpen(entry: Entry): void;
} & ItemExtras) {
  return (
    <ul className={styles.details} data-testid="files-details">
      {entries.map((entry) => {
        const change = changes?.get(entry.path);
        const nameField = extras.nameField?.(entry);
        if (nameField)
          return (
            <li key={entry.path}>
              <div className={styles.detailRow}>
                <DetailCells
                  change={change}
                  entry={entry}
                  nameField={nameField}
                />
              </div>
            </li>
          );
        const item = <li key={entry.path} {...dragProps(entry, extras)} />;
        return extras.menu ? (
          <WithMenu
            entry={entry}
            key={entry.path}
            menu={extras.menu}
            render={item}
          >
            <DetailRow change={change} entry={entry} onOpen={onOpen} />
          </WithMenu>
        ) : (
          <li key={entry.path} {...dragProps(entry, extras)}>
            <DetailRow change={change} entry={entry} onOpen={onOpen} />
          </li>
        );
      })}
    </ul>
  );
}
