/** The Files page's two lists, repositories and Folders, as cards: a tile
 * tinted by the channel that gives access, a title, a line about it, then
 * its channel and what else is known. Actions wait in the corner until the
 * card has the pointer or the keyboard. */
import { Hint } from "../shared/Hint";
import { listCard } from "../shared/ListCard";
import { type ReactNode, useEffect, useState } from "react";
import {
  DotsThreeIcon,
  HashIcon,
  LockIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { TINTS } from "../../web/app/tint";
import styles from "./Files.module.css";
import { type FolderSummary, itemUrl } from "../shared/file-server/folders";
import {
  imageMimeForPath,
  videoMimeForPath,
} from "../shared/file-server/paths";
import { thumbnail } from "../shared/file-server/thumbnails";

/** A card tint for each channel in `channels`, handed out in order so
 * channels differ while there are tints left; the same channel has the same
 * tint for everything it holds. */
export function channelTints(channels: readonly (string | null)[]) {
  const order = [...new Set(channels.map((id) => id ?? ""))].sort();
  const tints = new Map(order.map((id, index) => [id, index % TINTS]));
  return (channel: string | null | undefined) => tints.get(channel ?? "") ?? 0;
}

export function ChannelChip({
  locked,
  name,
}: {
  locked: boolean;
  name: string;
}) {
  const Icon = locked ? LockIcon : HashIcon;
  return (
    <Hint text={locked ? "Private channel" : "Channel"}>
      <span className={styles.chip}>
        <Icon size={12} aria-hidden="true" />
        <span className={styles.truncate}>{name}</span>
      </span>
    </Hint>
  );
}

/** In place of the channel, once that was deleted. */
export const GoneChip = () => (
  <span className={styles.chip}>
    <TrashIcon size={12} aria-hidden="true" />
    Channel deleted
  </span>
);
export const GONE_NOTE = "Choose another channel to open it again.";

/** The corner menu of a card the viewer may delete. */
export function DeleteMenu({
  label,
  name,
  onDelete,
}: {
  /** "Delete repository". */
  label: string;
  name: string;
  onDelete(): void;
}) {
  return (
    <MenuRoot>
      <MenuTrigger
        render={
          <IconButton
            variant="ghost"
            size="sm"
            aria-label={`More for ${name}`}
            title="More"
            icon={<DotsThreeIcon size={16} aria-hidden="true" />}
          />
        }
      />
      <MenuPopup align="end">
        <MenuItem tone="danger" onClick={onDelete}>
          <TrashIcon size={16} aria-hidden="true" /> {label}
        </MenuItem>
      </MenuPopup>
    </MenuRoot>
  );
}

export function ListCard({
  actions,
  children,
  icon,
  meta,
  note,
  onOpen,
  tint,
  title,
}: {
  actions?: ReactNode;
  /** Under the text, such as a Folder's pictures. */
  children?: ReactNode;
  icon: ReactNode;
  meta: ReactNode;
  note?: ReactNode;
  /** None for what can't be opened. */
  onOpen?: (() => void) | undefined;
  tint: number;
  title: string;
}) {
  const Body = onOpen ? "button" : "div";
  return (
    <div className={listCard.card} data-tint={tint}>
      <Body
        className={listCard.body}
        {...(onOpen ? { onClick: onOpen, type: "button" } : {})}
      >
        <span className={listCard.top}>
          <span className={styles.cardIcon}>{icon}</span>
          <span className={listCard.text}>
            <span
              className={listCard.title}
              data-actions={actions ? "" : undefined}
            >
              {title}
            </span>
            {note ? <span className={listCard.note}>{note}</span> : null}
          </span>
        </span>
        {children}
        <span className={listCard.meta}>{meta}</span>
      </Body>
      {actions ? <span className={listCard.actions}>{actions}</span> : null}
    </div>
  );
}

function Thumb({
  folder,
  modified,
  path,
}: {
  folder: string;
  modified: string;
  path: string;
}) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    const video = videoMimeForPath(path);
    void thumbnail(
      `folder:${folder}/${path}:${modified}`,
      itemUrl(folder, path, video ?? imageMimeForPath(path) ?? "image/png"),
      video ? "video" : "image",
    ).then((made) => live && made && setSrc(made.src));
    return () => {
      live = false;
    };
  }, [folder, path, modified]);
  return (
    <span className={styles.cardThumb}>
      {src ? <img alt="" src={src} /> : null}
    </span>
  );
}

/** A Folder's newest pictures and videos, and how many more it has. */
export function FolderPreview({
  folder,
  summary,
}: {
  folder: string;
  summary: FolderSummary;
}) {
  if (!summary.preview.length) return null;
  const rest = summary.media - summary.preview.length;
  return (
    <span className={styles.cardStrip}>
      {summary.preview.map((item) => (
        <Thumb
          folder={folder}
          key={item.path}
          modified={item.modified}
          path={item.path}
        />
      ))}
      {rest > 0 ? (
        <span className={styles.cardThumb} data-more="">
          +{rest}
        </span>
      ) : null}
    </span>
  );
}
