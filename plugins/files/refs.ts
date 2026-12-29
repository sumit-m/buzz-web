/** A repository's branches and tags, the rules its announcement sets on
 * them, and starting or deleting a branch: asked of the repository server
 * through the worker (`web/broker/repo-files.ts`), as the signed-in user. */
import { sentence } from "../shared/sentence";
import { useEffect, useState } from "react";
import { inCommunity } from "../../web/app/community";

type Coordinate = Readonly<{ owner: string; dtag: string }>;

export type RepoRef = Readonly<{ name: string; commit: string }>;
export type RepoRefs = Readonly<{
  /** The default branch's name. */
  branch: string | null;
  head: string | null;
  branches: readonly RepoRef[];
  tags: readonly RepoRef[];
}>;

const BRANCH = "refs/heads/";
const TAG = "refs/tags/";

export const branchRef = (name: string) => `${BRANCH}${name}`;
export const tagRef = (name: string) => `${TAG}${name}`;

/** A route's `ref`: a branch's or tag's full name. */
export const REF =
  /^refs\/(?:heads|tags)\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/;

/** A name a new branch may take: what the relay lists, and git accepts. */
export const validBranchName = (name: string) =>
  name.length <= 200 &&
  REF.test(branchRef(name)) &&
  !name.startsWith("-") &&
  !name.includes("..") &&
  name
    .split("/")
    .every((part) => !part.startsWith(".") && !/\.(?:lock)?$/.test(part));

/** What is wrong with `name` for a new branch, if anything. */
export const branchNameProblem = (
  name: string,
  taken: (name: string) => boolean,
) =>
  taken(name)
    ? "A branch with this name already exists."
    : validBranchName(name)
      ? undefined
      : "Use letters, digits, and / _ . - only.";

/** A free branch name for a change: `update-hours` for `Update hours.html`. */
export function newBranchFor(change: string, taken: (name: string) => boolean) {
  const wanted =
    change
      .replace(/(?<=[^\s.])\.[^.\s]*$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "changes";
  let free = wanted;
  for (let n = 2; taken(free); n++) free = `${wanted}-${n}`;
  return free;
}

export function shortRef(ref: string) {
  return ref.startsWith(TAG)
    ? ({ kind: "tag", name: ref.slice(TAG.length) } as const)
    : ({ kind: "branch", name: ref.slice(BRANCH.length) } as const);
}

/** The commit `ref` names, when the repository still has it. */
export const tipOf = (refs: RepoRefs, ref: string) => {
  const { kind, name } = shortRef(ref);
  return (kind === "tag" ? refs.tags : refs.branches).find(
    (known) => known.name === name,
  )?.commit;
};

export async function readRefs(
  { owner, dtag }: Coordinate,
  signal: AbortSignal,
): Promise<RepoRefs> {
  const query = new URLSearchParams({ owner, dtag });
  const response = await fetch(inCommunity(`/api/web/repo/refs?${query}`), {
    signal,
  });
  if (!response.ok) throw new Error("Unable to load the branches.");
  return response.json();
}

async function write(route: string, body: unknown, failed: string) {
  const response = await fetch(inCommunity(`/api/web/repo/${route}`), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    error?: string;
    stale?: boolean;
  };
  if (!response.ok)
    throw Object.assign(
      new Error(
        sentence(answer.error ?? `${failed} (error ${response.status})`),
      ),
      { stale: answer.stale === true },
    );
}

/** Starts branch `name` where `from` (a branch's or tag's full name) is. */
export const createBranch = (
  repository: Coordinate,
  name: string,
  from: string,
) =>
  write(
    "branch",
    { owner: repository.owner, dtag: repository.dtag, name, from },
    "Unable to create the branch",
  );

/** Deletes branch `name`, still at `commit`; `stale` when it moved first. */
export const deleteBranch = (
  repository: Coordinate,
  name: string,
  commit: string,
) =>
  write(
    "branch/delete",
    { owner: repository.owner, dtag: repository.dtag, name, commit },
    "Unable to delete the branch",
  );

/** Announces the viewer's repository again with the rule that lets channel
 * admins delete branches other than `branch`, the default one. */
export const allowBranchDelete = (
  dtag: string,
  tags: readonly (readonly string[])[],
  branch: string,
) => write("protect", { dtag, tags, branch }, "Unable to change the rule");

/** Whether rule pattern `pattern` covers `ref`, as the relay matches them:
 * part by part, `*` any one part, a closing `**` one or more. */
function covers(pattern: string, ref: string) {
  const wanted = pattern.split("/");
  const parts = ref.split("/");
  const open = wanted.at(-1) === "**";
  const fixed = open ? wanted.slice(0, -1) : wanted;
  return (
    (open ? parts.length > fixed.length : parts.length === fixed.length) &&
    fixed.every((part, index) => part === "*" || part === parts[index])
  );
}

export type Protection = Readonly<{
  /** Some rule names this ref. */
  ruled: boolean;
  noDelete: boolean;
  noRewrite: boolean;
  patchOnly: boolean;
  /** The least channel role a rule lets push, when one says. */
  push?: string;
}>;

const RANK = ["member", "admin", "owner"];

/** What the announcement's `buzz-protect` rules ask of `ref`, every rule
 * that covers it counting. */
export function protectionOf(
  tags: readonly (readonly string[])[],
  ref: string,
): Protection {
  const rules = tags
    .filter((tag) => tag[0] === "buzz-protect" && covers(tag[1] ?? "", ref))
    .flatMap((tag) => tag.slice(2));
  const push = rules
    .flatMap((rule) => (rule.startsWith("push:") ? [rule.slice(5)] : []))
    .sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0];
  return {
    ruled: rules.length > 0,
    noDelete: rules.includes("no-delete"),
    noRewrite: rules.includes("no-force-push"),
    patchOnly: rules.includes("require-patch"),
    ...(push ? { push } : {}),
  };
}

/** Why a member of channel role `role` can't push to `ref` themselves, when a
 * rule says so. */
export function pushBlocked(
  tags: readonly (readonly string[])[],
  ref: string,
  role: string | undefined,
) {
  const { patchOnly, push } = protectionOf(tags, ref);
  if (patchOnly) return "This branch only takes changes through a review.";
  if (push && RANK.indexOf(role ?? "") < RANK.indexOf(push))
    return push === "owner"
      ? "Only the channel's owner can commit to this branch."
      : "Only channel admins can commit to this branch.";
  return undefined;
}

/** The rule repositories were announced with before: no branch, default or
 * not, could be deleted by anyone. */
export const locksEveryBranch = (tags: readonly (readonly string[])[]) =>
  tags.some(
    (tag) =>
      tag.length === 4 &&
      tag[0] === "buzz-protect" &&
      tag[1] === "refs/heads/**" &&
      tag[2] === "no-force-push" &&
      tag[3] === "no-delete",
  );

type RefStateEvent = Readonly<{
  created_at: number;
  tags: readonly (readonly string[])[];
}>;

/** Each repository's default branch and last push, by `owner/dtag`, from the
 * relay's ref states (kind 30618). One names its repository by `d` alone,
 * which is enough: the relay gives a name to one owner per community. Its
 * `p` is whoever pushed last, not the owner. */
export function refStates(
  events: readonly RefStateEvent[],
  repositories: readonly Coordinate[],
) {
  const newest = new Map<string, { at: number; branch: string }>();
  for (const event of events) {
    const tag = (name: string) => event.tags.find((t) => t[0] === name)?.[1];
    const dtag = tag("d");
    const branch = tag("HEAD")?.match(/^ref: refs\/heads\/(.+)$/)?.[1];
    if (dtag && branch && event.created_at >= (newest.get(dtag)?.at ?? 0))
      newest.set(dtag, { at: event.created_at, branch });
  }
  const states = new Map<string, { at: number; branch: string }>();
  for (const { owner, dtag } of repositories) {
    const state = newest.get(dtag);
    if (state) states.set(`${owner}/${dtag}`, state);
  }
  return states;
}

export type RefsState =
  | { status: "loading" }
  | { status: "ready"; refs: RepoRefs }
  | { status: "error" };

/** The repository's branches and tags; `refresh` reads them again, keeping
 * the last answer on screen meanwhile. */
export function useRefs(owner: string, dtag: string, refresh: number) {
  const key = `${owner}/${dtag}`;
  const [held, setHeld] = useState<{
    key: string;
    state: RefsState;
    read?: number;
  }>({ key, state: { status: "loading" } });
  useEffect(() => {
    const controller = new AbortController();
    readRefs({ owner, dtag }, controller.signal).then(
      (refs) =>
        setHeld({ key, state: { status: "ready", refs }, read: refresh }),
      () =>
        controller.signal.aborted ||
        setHeld((was) =>
          was.key === key && was.state.status === "ready"
            ? { ...was, read: refresh }
            : { key, state: { status: "error" }, read: refresh },
        ),
    );
    return () => controller.abort();
  }, [owner, dtag, key, refresh]);
  const state: RefsState =
    held.key === key ? held.state : { status: "loading" };
  /** `current`: the answer is as new as the last `refresh`. */
  return { state, current: held.key === key && held.read === refresh };
}
