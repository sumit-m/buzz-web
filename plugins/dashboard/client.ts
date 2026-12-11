// The owner's dashboard asks buzz-agents' API beside the relay
// (`/server-admin/`), through the broker, which signs each request as the
// viewer (web/broker/server-admin.ts). The API answers only the community's
// owner; backups only the owner of every community on the server.
import { relayOrigin } from "../../src/features/communities/destination";

const ROUTES = "/api/web/server-admin/";

/** Bytes, or CPU in thousandths of a core. */
export type Split = Readonly<{ total: number; buzz: number; other: number }>;

export type Snapshot = Readonly<{
  id: string;
  shortId: string;
  /** Unix seconds. */
  time: number;
  tags: readonly string[];
  /** daily, weekly, monthly, yearly, oldest, before restore, or "". */
  keptAs: string;
  added: number | null;
  total: number | null;
}>;

export type Backups = Readonly<{
  enabled: boolean;
  offSince: number | null;
  lastRun: Readonly<{
    /** success, failed, running, or "" before any run. */
    result: string;
    started: number | null;
    finished: number | null;
  }>;
  nextRun: number | null;
  /** The last restore that finished. */
  restored: number | null;
  /** The backup volume: [total, used]. */
  volume: readonly [number, number] | null;
  snapshots: readonly Snapshot[];
}>;

export type AgentRow = Readonly<{
  name: string;
  pubkey: string | null;
  harness: string;
  /** running, waiting, starting, stopping, failed, stopped. */
  state: string;
  since: number | null;
  restarts: number;
  memory: number | null;
  turns: number;
  turnsBefore: number;
  failed: number;
  /** The last 30 days, and the 30 before. */
  usage?: Usage;
  usageBefore?: Usage;
}>;

/** Token counts; `input` without the cache reads and writes. */
export type Tokens = Readonly<{
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}>;

/** An agent's use over 30 days: `cost` is what its harness reported; turns
 * without a cost keep their tokens by model, to price at list prices. */
export type Usage = Tokens &
  Readonly<{
    cost: number;
    /** Whether any turn reported a cost, so $0 is free rather than unknown. */
    costReported: boolean;
    unpriced: Readonly<Record<string, Tokens>>;
    images: number;
    videos: number;
  }>;

/** [count now, added in the last 30 days]. */
type Count = readonly [number, number];
/** [now, before] over two 30-day windows. */
type Pair = readonly [number | null, number | null];

/** The relay database's metrics (buzz-agents src/dashboard/community.sql). */
export type Figures = Readonly<{
  owner: string | null;
  counts: Readonly<{
    members: Count;
    agents: Count;
    channels: Count;
    repositories: Count;
    invites: Count;
  }>;
  /** 60 UTC days, oldest first: [day (Unix s), people's messages, agents'
   * messages, active people, agent turns, failed turns, median first reply
   * (s) or null]. */
  days: readonly (readonly [
    number,
    number,
    number,
    number,
    number,
    number,
    number | null,
  ])[];
  /** Active people, and the median first reply in seconds. */
  active: Pair;
  firstReply: Pair;
  /** [ISO weekday 1–7, two-hour slot 0–11, messages], last 30 days. */
  heatmap: readonly (readonly [number, number, number])[] | null;
  /** [hex key, name, messages now, before]. */
  topMembers: readonly (readonly [string, string, number, number])[] | null;
  /** [channel id, name, messages now, before]. */
  topChannels: readonly (readonly [string, string, number, number])[] | null;
  /** [hex key, name, turns now, before, failed now]. */
  agentTurns:
    | readonly (readonly [string, string, number, number, number])[]
    | null;
  /** [channel id, name, bytes]. */
  mediaByChannel: readonly (readonly [string, string, number])[] | null;
  /** Channel id → name, for the channels and Folders shown. */
  channels: Readonly<Record<string, string>> | null;
  databaseBytes: number;
}>;

export type Community = Readonly<{
  owner: string | null;
  certExpiry: number | null;
  figures: Figures | null;
  agents: readonly AgentRow[];
  /** [name, channel id, bytes]. */
  folders: readonly (readonly [string, string, number])[];
  /** [name, bytes], largest first. */
  repositories: readonly (readonly [string, number])[];
  attention: readonly string[];
  /** Why some of its metrics couldn't be read. */
  errors: readonly string[];
}>;

export type JobStatus = Readonly<{
  job: Readonly<
    | { kind: "download" | "restore"; snapshot: string }
    | { kind: "restore-file"; snapshot?: undefined }
    | { kind: "update"; snapshot?: undefined }
  > | null;
  /** running, done or failed. */
  state: string;
  steps: readonly string[];
  step: number;
  error: string | null;
  started: number;
  finished: number | null;
}>;

export type Dashboard = Readonly<{
  /** When the server gathered these (Unix s); every minute. */
  at: number;
  host: string;
  server: Readonly<{
    memory: Split;
    cpu: Split;
    disk: Split;
    uptimeSecs: number;
    updates: number | null;
    securityUpdates: number | null;
    rebootRequired: boolean;
  }>;
  storage: Readonly<{
    /** database, media, git, folders, workspaces, backups. */
    parts: Readonly<Record<string, number>>;
    /** [total, used]. */
    disk: readonly [number, number];
    /** [Unix s, used bytes] a day, oldest first. */
    history: readonly (readonly [number, number])[];
    daysLeft: number | null;
  }>;
  community: Community;
  /** The viewer owns every community on this server: the backups are
   * theirs to see. */
  serverOwner: boolean;
  /** Every community on this server, for its owner: a restore puts back
   * all of them. */
  communities?: readonly string[];
  backups?: Backups;
  job?: JobStatus | null;
  /** Our released packages, for the server's owner; null on a server set
   * up without buzz-server. */
  packages?: Packages | null;
}>;

/** A package as buzz-server installed it and its latest release on GitHub:
 * tags `<name>-<date>-<time>-<commit>`. `installed` is null for a media
 * agent whose harness isn't installed; `latest` until GitHub answered. */
export type Package = Readonly<{
  name: string;
  installed: string | null;
  latest: string | null;
}>;

export type Packages = Readonly<{
  rows: readonly Package[];
  /** When the server last asked GitHub (Unix s). */
  checked: number | null;
}>;

/** A route for `community` (its wss:// or https:// URL). */
function route(community: string, path: string) {
  const origin = relayOrigin(community);
  const query =
    origin !== location.origin
      ? `?${new URLSearchParams({ community: origin })}`
      : "";
  return `${ROUTES}${path}${query}`;
}

/** The server's refusal, with its status. */
export class DashboardError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(
  url: string,
  signal: AbortSignal | undefined,
  body?: unknown,
): Promise<T | undefined> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    signal: signal ?? null,
    ...(body === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) {
    const reason = await response
      .json()
      .then((value: { error?: unknown }) => value.error)
      .catch(() => undefined);
    throw new DashboardError(
      typeof reason === "string" && reason
        ? reason
        : `The server answered ${response.status}`,
      response.status,
    );
  }
  return response.status === 204 ? undefined : ((await response.json()) as T);
}

export const readDashboard = (community: string, signal?: AbortSignal) =>
  call<Dashboard>(route(community, "dashboard"), signal) as Promise<Dashboard>;

export const readAttention = (community: string, signal?: AbortSignal) =>
  call<{ reasons: string[] }>(route(community, "attention"), signal).then(
    (value) => value?.reasons ?? [],
  );

export const readJob = (community: string, signal?: AbortSignal) =>
  call<JobStatus | null>(route(community, "job"), signal).then(
    (value) => value ?? null,
  );

export const switchBackups = (community: string, enabled: boolean) =>
  call<void>(route(community, "backup"), undefined, { enabled });

/** A link to the snapshot as a tar archive, for the browser to fetch once. */
export const downloadLink = (community: string, snapshot: string) =>
  call<{ url: string }>(
    route(community, `backups/${snapshot}/download`),
    undefined,
    {},
  ).then((value) => value?.url ?? "");

/** `safety: false` skips the snapshot of the current state first. */
export const restoreSnapshot = (
  community: string,
  snapshot: string,
  safety: boolean,
) =>
  call<void>(route(community, `backups/${snapshot}/restore`), undefined, {
    safety,
  });

/** A link to send a backup file of `size` bytes to, once, within an hour. */
export const uploadLink = (community: string, size: number) =>
  call<{ url: string }>(route(community, "upload"), undefined, { size }).then(
    (value) => value?.url ?? "",
  );

/** Sends `file` to an upload link, reporting the bytes sent so far. */
export function uploadBackup(
  url: string,
  file: Blob,
  onProgress: (sent: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    // fetch reports no upload progress; XMLHttpRequest does.
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("content-type", "application/x-tar");
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) return resolve();
      let reason = "";
      try {
        reason =
          (JSON.parse(request.responseText) as { error?: string }).error ?? "";
      } catch {}
      reject(
        new DashboardError(
          reason || `The server answered ${request.status}`,
          request.status,
        ),
      );
    };
    request.onerror = () =>
      reject(new DashboardError("The upload stopped; check the connection", 0));
    request.onabort = () => reject(new DashboardError("Upload cancelled", 0));
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

/** Asks GitHub for the latest releases now; the figures show it within a
 * few seconds, once the collector has run. */
export const checkPackages = (community: string) =>
  call<void>(route(community, "check"), undefined, {});

/** Installs every newer release (buzz-server update) as a job. */
export const updatePackages = (community: string) =>
  call<void>(route(community, "update"), undefined, {});

export const restoreFile = (community: string, safety: boolean) =>
  call<void>(route(community, "restore-file"), undefined, { safety });

/** Whether `password` is the one that locks the key in this browser; the
 * broker checks it and nothing leaves the browser. */
export async function verifyPassword(password: string) {
  const web = (
    globalThis as {
      __BUZZ_WEB__?: { verifyPassword?: (p: string) => Promise<boolean> };
    }
  ).__BUZZ_WEB__;
  return (await web?.verifyPassword?.(password)) ?? false;
}
