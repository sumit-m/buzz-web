/**
 * The `.json` sidecar mage-agent and imagine-agent post beside a generated
 * image or video (same file name): its prompt plus labelled fields for the
 * info sidebar. Ported from the 0.X desktop client's `imageSidecar.ts` and
 * `imageSidecarMatch.ts`; keep them in step. Pure: no React.
 */
import type { Attachment } from "../../src/features/relay/contracts";
import { VIDEO_MODE } from "../composer/state";

export type SidecarField = {
  label: string;
  value: string;
};

/** The upload an edit started from, as its imeta fields. */
export type SidecarSource = {
  url: string;
  m?: string;
  x?: string;
  size?: string;
  dim?: string;
  /** Where the repo the file was saved to keeps this source (`.sources/<sha256>.<ext>`). */
  path?: string;
};

/**
 * What mage-agent and imagine-agent add as `buzz`: how the image or video was
 * made, the uploads it was made from (in order), which of them was a video's
 * first frame, and the repo it was saved to (`<owner>/<repo>`). Older
 * sidecars have none, or a single `source`.
 */
export type ImageOrigin = {
  mode: OriginMode;
  sources: SidecarSource[];
  /** A video's first frame among `sources` (1-based), or `none`. */
  frame: string | null;
  repo: string | null;
};

const ORIGIN_MODES = [
  "generate",
  "edit",
  "video",
  "video-extend",
  "video-edit",
] as const;
export type OriginMode = (typeof ORIGIN_MODES)[number];

/** Whether the file is a video (made, extended or edited). */
export function isVideoOrigin(origin: ImageOrigin | null): boolean {
  return Boolean(origin?.mode.startsWith("video"));
}

export type ImageSidecar = {
  prompt: string | null;
  fields: SidecarField[];
  /** Every scalar value by its key, for starting an edit from this image. */
  values: Record<string, string>;
  origin: ImageOrigin | null;
};

/** Shown elsewhere (file name, prompt, dimensions) or not wanted in the sidebar. */
const HIDDEN_KEYS = new Set([
  "name",
  "prompt",
  "result_url",
  "width",
  "height",
  "generation_mode",
  "status",
  "expires_at",
  "history_id",
  "extend_by",
  "output_tokens",
]);

const KNOWN_FIELDS: Array<{
  key: string;
  label: string;
  format?: (value: unknown) => string | null;
}> = [
  { key: "model_id", label: "Model" },
  { key: "architecture", label: "Architecture" },
  { key: "dimensions", label: "Dimensions" },
  { key: "resolution", label: "Resolution" },
  { key: "aspect_ratio", label: "Aspect Ratio" },
  {
    key: "duration",
    label: "Length",
    format: (value) => (typeof value === "number" ? `${value}s` : null),
  },
  {
    key: "voices",
    label: "Voices",
    format: (value) =>
      Array.isArray(value) && value.every((v) => typeof v === "string")
        ? value.join(", ") || null
        : null,
  },
  {
    key: "duration_sec",
    label: "Duration",
    format: (value) =>
      typeof value === "number" ? `${Math.round(value * 10) / 10}s` : null,
  },
  { key: "type", label: "Type" },
  { key: "created_at", label: "Created", format: formatDate },
];

export function sidecarPathFor(imagePath: string): string {
  const slash = imagePath.lastIndexOf("/");
  const dot = imagePath.lastIndexOf(".");
  const stem = dot > slash + 1 ? imagePath.slice(0, dot) : imagePath;
  return `${stem}.json`;
}

function formatDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = date.toLocaleDateString(undefined, { dateStyle: "medium" });
  const time = date.toLocaleTimeString(undefined, { timeStyle: "short" });
  return `${day} ${time}`;
}

function scalarText(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return null;
}

function titleCase(key: string): string {
  return key
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => (word[0] ?? "").toUpperCase() + word.slice(1))
    .join(" ");
}

export function parseImageSidecar(text: string): ImageSidecar | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = { ...(data as Record<string, unknown>) };
  if (typeof record.width === "number" && typeof record.height === "number") {
    record.dimensions = `${record.width} × ${record.height}`;
  }

  const values: Record<string, string> = {};
  for (const [key, raw] of Object.entries(record)) {
    const value = scalarText(raw);
    if (value) values[key] = value;
  }

  const fields: SidecarField[] = [];
  const used = new Set(HIDDEN_KEYS);
  for (const known of KNOWN_FIELDS) {
    used.add(known.key);
    if (!(known.key in record)) continue;
    const value = (known.format ?? scalarText)(record[known.key]);
    if (value) fields.push({ label: known.label, value });
  }
  for (const [key, raw] of Object.entries(record)) {
    if (used.has(key)) continue;
    const value = scalarText(raw);
    if (value) fields.push({ label: titleCase(key), value });
  }

  return {
    prompt: scalarText(record.prompt),
    fields,
    values,
    origin: parseOrigin(record.buzz),
  };
}

function parseOrigin(raw: unknown): ImageOrigin | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const origin = raw as Record<string, unknown>;
  const mode = ORIGIN_MODES.find((candidate) => candidate === origin.mode);
  if (!mode) return null;
  const listed = Array.isArray(origin.sources)
    ? origin.sources
    : origin.source
      ? [origin.source]
      : [];
  const sources = listed.flatMap((raw) => {
    const source = parseSource(raw);
    return source ? [source] : [];
  });
  return {
    mode,
    sources,
    frame: scalarText(origin.frame),
    repo: scalarText(origin.repo),
  };
}

function parseSource(raw: unknown): SidecarSource | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const fields = raw as Record<string, unknown>;
  const url = scalarText(fields.url);
  if (!url || !/^https?:\/\//.test(url)) return null;
  const source: SidecarSource = { url };
  for (const key of ["m", "x", "size", "dim"] as const) {
    const value = scalarText(fields[key]);
    if (value) source[key] = value;
  }
  const path = scalarText(fields.path);
  if (path && /^\.sources\/[0-9a-f]{64}\.[a-z0-9]+$/.test(path))
    source.path = path;
  return source;
}

const stem = (filename: string) => {
  const dot = filename.lastIndexOf(".");
  return (dot > 0 ? filename.slice(0, dot) : filename).toLowerCase();
};

/** A sidecar is matched by its file name, not its type: on Linux the agents
 * post it as `application/octet-stream` under a `.bin` URL. */
const isSidecar = (attachment: Attachment) =>
  attachment.kind === "file" &&
  (attachment.mime === "application/json" ||
    (attachment.name?.toLowerCase().endsWith(".json") ?? false));

export type MediaPair = Readonly<{ media: Attachment; sidecar: Attachment }>;

/** Each image or video in a message with the `.json` beside it (same stem). */
export function mediaPairs(attachments: readonly Attachment[]): MediaPair[] {
  const sidecars = attachments.filter(isSidecar);
  return attachments.flatMap((media) => {
    if ((media.kind !== "image" && media.kind !== "video") || !media.name)
      return [];
    const name = stem(media.name);
    const sidecar = sidecars.find(
      (file) => file.name && stem(file.name) === name,
    );
    return sidecar ? [{ media, sidecar }] : [];
  });
}

/** Whether Regenerate can make the request again: a fresh generation, or an
 * edit whose sources are all known by hash. */
export function canRegenerate(origin: ImageOrigin | null): boolean {
  if (!origin) return false;
  if (origin.sources.length > 0) return origin.sources.every((s) => s.x);
  return origin.mode === "generate" || origin.mode === "video";
}

/**
 * The panel Regenerate rebuilds from an origin: how many images and videos
 * its sources attach, and for a video the mode and the picks the sidecar
 * keeps in its origin (first frame; Extend or Edit).
 */
export function regenerateSetup(origin: ImageOrigin): {
  images: number;
  options: { mode?: string; picks: Record<string, string>; videos: number };
} {
  const videos = origin.sources.filter((s) => s.m?.startsWith("video/")).length;
  const images = origin.sources.length - videos;
  if (!isVideoOrigin(origin)) return { images, options: { picks: {}, videos } };
  const picks: Record<string, string> = {};
  if (origin.frame) picks.frame = origin.frame;
  if (origin.mode === "video-extend") picks.action = "extend";
  if (origin.mode === "video-edit") picks.action = "edit";
  return { images, options: { mode: VIDEO_MODE, picks, videos } };
}

/** A source as the upload a new message attaches. */
export function uploadedFromSource(source: SidecarSource, at: number) {
  const type = source.m ?? "image/jpeg";
  return {
    name: `source-${at + 1}.${type.split("/")[1] ?? "jpg"}`,
    url: source.url,
    type,
    size: Number(source.size) || 0,
    sha256: source.x ?? "",
    ...(source.dim ? { dim: source.dim } : {}),
  };
}

/** When the agent's public copy stops working (`expires_at`), if it says. */
export function linkExpiry(values: Readonly<Record<string, string>>) {
  const expires = values.expires_at ? new Date(values.expires_at) : null;
  return expires && !Number.isNaN(expires.getTime()) ? expires : null;
}

/** The agent's public copy (`result_url`: mage's lasts 30 days, imagine's
 * minutes) until `expires_at`, as 0.X's sidebar. */
export function publicLink(
  values: Readonly<Record<string, string>>,
  now = Date.now(),
) {
  const known = linkExpiry(values);
  if (known && known.getTime() <= now) return null;
  let href: string | null = null;
  try {
    const url = new URL(values.result_url ?? "");
    if (url.protocol === "https:" || url.protocol === "http:") href = url.href;
  } catch {}
  if (!href) return null;
  return {
    href,
    title: known
      ? `Open in browser (link expires ${known.toLocaleDateString(undefined, { dateStyle: "medium" })})`
      : "Open in browser",
  };
}
