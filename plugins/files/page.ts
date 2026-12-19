/** The Files page's address, and links into it from elsewhere in the app. */
import { communityOrigin } from "../../web/app/community";
import { NAME } from "./paths";

export const PLUGIN_ID = "buzz-web.files";
export const PAGE_ID = "files";

const CLONE_PATH = /^\/git\/([0-9a-f]{64})\/([^/]+)\.git\/?$/;
const FULL_COMMIT = /^[0-9a-f]{40,64}$/;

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
