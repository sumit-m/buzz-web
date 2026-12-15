/**
 * Tile thumbnails made in the browser from a file's bytes: an image drawn to
 * a canvas, a video's first frame. Made one or two at a time in the order
 * asked, and kept in memory only (by blob id, so a file is drawn once per
 * tab), the oldest given up past KEEP; one that could not be made is tried
 * again after RETRY_MS. The browser counterpart of 0.X's
 * `repositoryThumbnails.ts` and `repositoryVideo.ts`.
 */

export type Thumbnail = Readonly<{
  src: string;
  width: number;
  height: number;
}>;

/** The longest thumbnail edge, as 0.X made them. */
const EDGE = 480;
const AT_ONCE = 2;
const TIMEOUT_MS = 20_000;
/** Thumbnails kept at once; about 20 KB each. */
const KEEP = 500;
/** How long a thumbnail that could not be made stays given up before the
 * next ask tries again. Long enough that re-renders don't retry it. */
const RETRY_MS = 45_000;

type Drawn = { blob: Blob; width: number; height: number };

function scaled(width: number, height: number) {
  const scale = Math.min(1, EDGE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function draw(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<Drawn | null> {
  const size = scaled(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  context.drawImage(source, 0, 0, size.width, size.height);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve(blob ? { blob, width, height } : null),
      "image/jpeg",
      0.8,
    ),
  );
}

async function fromImage(url: string): Promise<Drawn | null> {
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  await image.decode();
  return image.naturalWidth > 0
    ? draw(image, image.naturalWidth, image.naturalHeight)
    : null;
}

function fromVideo(url: string): Promise<Drawn | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: Drawn | null) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve(value);
    };
    timer = setTimeout(() => finish(null), TIMEOUT_MS);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.addEventListener("error", () => finish(null), { once: true });
    video.addEventListener(
      "loadeddata",
      () => {
        // A frame just past the start, which some encoders leave black.
        video.currentTime = Math.min(0.1, (video.duration || 0.2) / 2);
      },
      { once: true },
    );
    video.addEventListener(
      "seeked",
      () => {
        const { videoWidth: width, videoHeight: height } = video;
        if (!width || !height) return finish(null);
        void draw(video, width, height).then(finish, () => finish(null));
      },
      { once: true },
    );
    video.src = url;
  });
}

type Kept = {
  result: Promise<Thumbnail | null>;
  settled: boolean;
  failedAt?: number;
};

const made = new Map<string, Kept>();
const waiting: (() => void)[] = [];
let running = 0;

function turn<T>(run: () => Promise<T>): Promise<T> {
  return new Promise<void>((start) => {
    if (running < AT_ONCE) {
      running++;
      start();
    } else waiting.push(start);
  })
    .then(run)
    .finally(() => {
      const next = waiting.shift();
      if (next) next();
      else running--;
    });
}

/** Gives up the oldest settled thumbnails past KEEP, releasing their object
 * URLs. One still being made is left: a tile is waiting for its URL. */
function trim() {
  for (const [key, kept] of made) {
    if (made.size <= KEEP) return;
    if (!kept.settled) continue;
    made.delete(key);
    void kept.result.then((value) => value && URL.revokeObjectURL(value.src));
  }
}

/** The thumbnail of the file at `url` (blob id `key`), or null when the
 * browser can't draw it. */
export function thumbnail(
  key: string,
  url: string,
  kind: "image" | "video",
): Promise<Thumbnail | null> {
  const kept = made.get(key);
  if (kept) {
    // Most recently used last, so `trim` gives up the oldest.
    made.delete(key);
    const stale =
      kept.failedAt !== undefined && Date.now() - kept.failedAt > RETRY_MS;
    if (!stale) {
      made.set(key, kept);
      return kept.result;
    }
  }
  const entry: Kept = { result: Promise.resolve(null), settled: false };
  entry.result = turn(() =>
    (kind === "video" ? fromVideo(url) : fromImage(url)).catch(() => null),
  ).then((drawn) => {
    entry.settled = true;
    if (!drawn) {
      entry.failedAt = Date.now();
      return null;
    }
    return {
      src: URL.createObjectURL(drawn.blob),
      width: drawn.width,
      height: drawn.height,
    };
  });
  made.set(key, entry);
  trim();
  return entry.result;
}
