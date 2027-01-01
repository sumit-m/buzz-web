/** The Files page's address, and links into it from elsewhere in the app. */
import { communityOrigin } from "../../web/app/community";
import type { FilesRoute } from "./Browser";
import type { FolderRoute } from "./FolderPage";
import { type EntityRoute, entityHref } from "../../src/features/repos/routes";
import { NAME } from "../shared/file-server/paths";

export const PLUGIN_ID = "buzz-web.files";
export const PAGE_ID = "files";

const CLONE_PATH = /^\/git\/([0-9a-f]{64})\/([^/]+)\.git\/?$/;
const FULL_COMMIT = /^[0-9a-f]{40,64}$/;

const ENTITY_TABS = {
  files: undefined,
  commits: "commits",
  issues: "tasks",
  prs: "review",
  contributors: "contributors",
  channels: "channels",
} as const;

/** Where Files shows what Buzz's own link names: a repository, or one of its
 * commits, tasks or reviews. */
export function entityRoute(entity: EntityRoute): FilesRoute {
  const { owner, dtag } = entity;
  if (entity.type !== "repo")
    return {
      owner,
      dtag,
      tab: entity.type === "pr" ? "review" : "tasks",
      item: entity.id,
    };
  const tab = entity.tab ? ENTITY_TABS[entity.tab] : "overview";
  return {
    owner,
    dtag,
    ...(tab ? { tab } : {}),
    ...(entity.commit ? { commit: entity.commit } : {}),
  };
}

/** Buzz's own link to a commit, task or review, which its other apps open
 * too; undefined for anything only Files shows. */
function entityLink(route: FilesRoute): string | undefined {
  const { owner, dtag, tab, item, commit } = route;
  if (tab === "commits" && commit)
    return entityHref({ type: "repo", owner, dtag, tab, commit });
  if (item && (tab === "tasks" || tab === "review"))
    return entityHref({
      type: tab === "tasks" ? "issue" : "pr",
      owner,
      dtag,
      id: item,
    });
  return undefined;
}

/** The `buzz://` link that opens Files on `route`, for chats and anything else
 * that takes a Buzz link. It names no community, as a message link doesn't:
 * it opens in the one it is read in. */
export function filesLink(route: FilesRoute | FolderRoute): string {
  const entity = "folder" in route ? undefined : entityLink(route);
  if (entity) return entity;
  const query = new URLSearchParams({ id: PLUGIN_ID, page: PAGE_ID });
  for (const [key, value] of Object.entries(route))
    if (value) query.set(`route.${key}`, value);
  // `+` would reach a reader that doesn't decode forms as a plus sign.
  return `buzz://plugin?${query.toString().replaceAll("+", "%20")}`;
}

/** A same-page link that opens Files on `commit` in the repository at
 * `cloneUrl`, when that is a clone URL on `origin`'s server: the commit
 * itself when it is a full hash, else the repository's Commits. Null for
 * any other address. */
export function commitHref(
  cloneUrl: string,
  commit: string,
  origin: string,
): string | null {
  let url: URL;
  try {
    url = new URL(cloneUrl);
  } catch {
    return null;
  }
  const [, owner, dtag] = url.pathname.match(CLONE_PATH) ?? [];
  if (url.origin !== origin || !owner || !dtag || !NAME.test(dtag)) return null;
  const params = {
    owner,
    dtag,
    tab: "commits",
    ...(FULL_COMMIT.test(commit) ? { commit } : {}),
  };
  const address = {
    version: 1,
    kind: "page",
    pluginId: PLUGIN_ID,
    pageId: PAGE_ID,
    route: { version: 1, params },
  };
  return `#buzz=${encodeURIComponent(JSON.stringify(address))}`;
}

/** `commitHref` for a repository on this community's server. */
export const repositoryCommitHref = (cloneUrl: string, commit: string) =>
  commitHref(cloneUrl, commit, communityOrigin());
