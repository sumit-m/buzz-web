/** Links to Folders, repositories and what's in them: what one leads to, and
 * the controls that copy one. */
import { parseBuzzLink } from "../../src/features/navigation/buzz-links";
import { writeClipboardText } from "../../src/shared/clipboard";
import { LinkIcon } from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { MenuItem } from "../../src/shared/design-system/ui/Menu";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { type FilesRoute, parseFilesRoute, parseFolderRoute } from "./Browser";
import type { FolderRoute } from "./FolderPage";
import type { Linked } from "./linked";
import { entityRoute, filesLink, PAGE_ID, PLUGIN_ID } from "./page";
import { fileName } from "../shared/file-server/paths";

type LinkRoute = FilesRoute | FolderRoute;

export function parseFilesLink(url: string): LinkRoute | null {
  const link = parseBuzzLink(url);
  if (link?.format !== "plugin" || link.pluginId !== PLUGIN_ID) return null;
  if (link.pageId !== undefined && link.pageId !== PAGE_ID) return null;
  return parseFolderRoute(link.params) ?? parseFilesRoute(link.params);
}

/** Where Files opens `url`, one of its own links or Buzz's to a repository or
 * to something in one. */
export function linkRoute(url: string): LinkRoute | null {
  const link = parseBuzzLink(url);
  return link?.format === "entity"
    ? parseFilesRoute(entityRoute(link.route))
    : parseFilesLink(url);
}

/** What a card says `route` leads to; undefined for one file, which has a card
 * of its own (`LinkedFile.tsx`). */
export function linkedIn(route: LinkRoute): Linked | undefined {
  if (route.archive) return undefined;
  const { path } = route;
  if ("folder" in route) {
    const { file, folder } = route;
    if (file) return undefined;
    return path
      ? { kind: "directory", folder, path }
      : { kind: "folder", folder };
  }
  const { owner, dtag, tab, item, commit, ref } = route;
  if (tab === "review" && item)
    return { kind: "review", owner, dtag, id: item };
  if (tab === "tasks" && item) return { kind: "task", owner, dtag, id: item };
  if (tab === "commits" && commit)
    return { kind: "commit", owner, dtag, commit };
  if (tab || !path) return { kind: "repository", owner, dtag };
  return path.endsWith("/")
    ? { kind: "directory", owner, dtag, path, ...(ref ? { ref } : {}) }
    : undefined;
}

/** What the link points at: the innermost file or folder it names, else the
 * Folder or repository. */
export function linkedItem(route: LinkRoute) {
  const inside =
    ("file" in route ? route.file : undefined) ?? route.path ?? route.archive;
  if (inside)
    return {
      name: fileName(inside.replace(/\/$/, "")),
      type: inside.endsWith("/") ? ("directory" as const) : ("file" as const),
    };
  return "folder" in route
    ? { name: route.folder, type: "directory" as const }
    : { name: route.dtag, type: "repository" as const };
}

function useCopyLink(route: LinkRoute) {
  const notify = useToastNotification();
  return () =>
    writeClipboardText(filesLink(route)).then(
      () => notify("Link copied.", "success"),
      () => notify("Unable to copy the link.", "error"),
    );
}

export function CopyLinkItem({ route }: { route: LinkRoute }) {
  const copy = useCopyLink(route);
  return (
    <MenuItem onClick={() => void copy()}>
      <LinkIcon size={16} aria-hidden="true" /> Copy link
    </MenuItem>
  );
}

export function CopyLinkButton({ route }: { route: LinkRoute }) {
  const copy = useCopyLink(route);
  return (
    <IconButton
      aria-label="Copy link"
      icon={<LinkIcon size={16} aria-hidden="true" />}
      onClick={() => void copy()}
      size="sm"
      title="Copy link"
      variant="ghost"
    />
  );
}
