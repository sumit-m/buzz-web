// A repository's branches and tags as the relay lists them, and the pushes
// that create or delete a branch. The relay decides who may; its refusal is
// the answer.
import type { Git } from "./review";

export type Refs = {
  /** The default branch's name, when the relay names one. */
  branch: string | null;
  /** What HEAD points at; null for an empty repository. */
  head: string | null;
  /** Each branch and tag's commit by its full name. A tag with a message
   * names the commit it marks. */
  tips: Map<string, string>;
  sha256: boolean;
};

const BRANCH = "refs/heads/";
const TAG = "refs/tags/";

/** A branch or tag name the relay lists: letters, digits and `/_.-`, each
 * part non-empty, none hidden or a lock file. */
export function isRefName(name: unknown): name is string {
  if (typeof name !== "string" || name.length > 250) return false;
  const short = name.startsWith(BRANCH)
    ? name.slice(BRANCH.length)
    : name.startsWith(TAG)
      ? name.slice(TAG.length)
      : null;
  return (
    short !== null &&
    /^[A-Za-z0-9/_.-]+$/.test(short) &&
    !short.startsWith("-") &&
    !short.includes("..") &&
    short
      .split("/")
      .every(
        (part) => part && !part.startsWith(".") && !/\.(?:lock)?$/.test(part),
      )
  );
}

export const branchRef = (name: string) => `${BRANCH}${name}`;

/** `git ls-remote --symref` output. */
export function parseRefs(listing: string): Refs {
  const tips = new Map<string, string>();
  let branch: string | null = null;
  let head: string | null = null;
  for (const line of listing.split("\n")) {
    const symbolic = line.match(/^ref: refs\/heads\/(\S+)\tHEAD$/);
    if (symbolic) {
      branch = symbolic[1] as string;
      continue;
    }
    const [, oid, name] = line.match(/^([0-9a-f]{40,64})\t(\S+)$/) ?? [];
    if (!oid || !name) continue;
    if (name === "HEAD") head = oid;
    else if (name.endsWith("^{}")) {
      const tag = name.slice(0, -3);
      if (isRefName(tag)) tips.set(tag, oid);
    } else if (isRefName(name)) tips.set(name, oid);
  }
  return { branch, head, tips, sha256: head?.length === 64 };
}

/** The listing as the page shows it: the default branch first, the rest by
 * name. */
export function listRefs(refs: Refs) {
  const named = (prefix: string) =>
    [...refs.tips]
      .filter(([name]) => name.startsWith(prefix))
      .map(([name, commit]) => ({ name: name.slice(prefix.length), commit }))
      .sort(
        (a, b) =>
          Number(b.name === refs.branch) - Number(a.name === refs.branch) ||
          a.name.localeCompare(b.name),
      );
  return {
    branch: refs.branch,
    head: refs.head,
    branches: named(BRANCH),
    tags: named(TAG).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const refused = (message: string, extra: object = {}) =>
  Object.assign(new Error(message), { status: 409, ...extra });

/** The relay's answer to its own push hook: each refused ref and why. */
function denials(line: string) {
  try {
    const answer = JSON.parse(line) as {
      denials?: { reason?: unknown }[];
    };
    const reasons = (answer.denials ?? []).flatMap(({ reason }) =>
      typeof reason === "string" && reason ? [reason] : [],
    );
    return reasons.length ? reasons.join("; ") : undefined;
  } catch {
    return undefined;
  }
}

/** Why the relay turned a push down, from what git printed: the reasons its
 * hook lists, else the first line that reads like one. */
export function refusal(detail: string) {
  const lines = detail
    .split("\n")
    .map((line) => line.replace(/^remote:\s*/, "").trim())
    .filter(Boolean);
  for (const line of lines) {
    const listed = line.startsWith("{") ? denials(line) : undefined;
    if (listed) return listed.slice(0, 300);
  }
  const reason =
    lines.find((line) => /requires|denied|not allowed|refused/i.test(line)) ??
    lines.find((line) => /rejected|error/i.test(line));
  return reason?.replace(/^(?:error|fatal):\s*/i, "");
}

async function push(git: Git, url: string, lease: string, refspec: string) {
  const { code, out, err } = await git(
    ["push", "--porcelain", `--force-with-lease=${lease}`, "--", url, refspec],
    { remote: true },
  );
  if (!code) return;
  const detail = `${err}\n${out.toString("utf8")}`;
  if (/stale info/i.test(detail))
    throw refused(
      "The branch changed in the meantime. Check it, then try again.",
      { stale: true },
    );
  throw refused(refusal(detail) ?? "The server refused the push");
}

/** Starts branch `name` at `commit`; refused when the name is taken. */
export const createBranch = (
  git: Git,
  url: string,
  name: string,
  commit: string,
) => push(git, url, `${branchRef(name)}:`, `${commit}:${branchRef(name)}`);

/** Deletes branch `name`, still at `commit`. */
export const deleteBranch = (
  git: Git,
  url: string,
  name: string,
  commit: string,
) => push(git, url, `${branchRef(name)}:${commit}`, `:${branchRef(name)}`);
