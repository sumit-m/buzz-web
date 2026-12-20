/**
 * One repository file: an image or video as wide as the free space, or as
 * tall as the visible pane when that is smaller, beside its info sidebar
 * when the folder holds its `.json` sidecar, with Previous and Next to the
 * folder's other images and videos; any other file as `FileContent` shows
 * it. Ported from 0.X's `RepositoryImageView.tsx`.
 */
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { RelaySession } from "../../src/features/relay/session";
import { parseImageSidecar, sidecarPathFor } from "../media/sidecar";
import { blobUrl, readText } from "./client";
import { FileToolbar } from "../viewer/DocumentView";
import { FileContent } from "./FileContent";
import { MediaSidebar } from "./MediaSidebar";
import {
  fileFormat,
  fileName,
  imageMimeForPath,
  type RepoFile,
  relativePath,
  videoMimeForPath,
} from "./paths";
import type { FileLocation, Repository } from "./relocate";
import { type MediaSteps, SteppedMedia } from "./SteppedMedia";
import styles from "./Files.module.css";

/** Below the media, matching the page's padding. */
const BOTTOM_PADDING_PX = 24;

type Box = { height: number; width: number };

function scrollParent(element: HTMLElement): HTMLElement {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  }
  return document.documentElement;
}

/** The element's width, and the height from its top (scrolled to the top)
 * to the bottom of the pane that scrolls it. */
function useVisibleBox(ref: RefObject<HTMLElement | null>) {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const pane = scrollParent(element);
    const measure = () => {
      const top =
        element.getBoundingClientRect().top -
        pane.getBoundingClientRect().top +
        pane.scrollTop;
      const width = Math.floor(element.clientWidth);
      const height = Math.max(
        160,
        Math.floor(pane.clientHeight - top - BOTTOM_PADDING_PX),
      );
      setBox((current) =>
        current?.width === width && current.height === height
          ? current
          : { height, width },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [ref]);
  return box;
}

/** A file's text, read again only when the blob changes: callers rebuild
 * `repository` and `file` on every render. */
function useText(repository: Repository, file: RepoFile | null) {
  const { owner, dtag } = repository;
  const hash = file?.hash;
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    setText(null);
    if (!hash) return;
    let live = true;
    void readText({ owner, dtag }, { hash }).then(
      (value) => live && setText(value),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [owner, dtag, hash]);
  return text;
}

/** A repository file's sidebar, from its `.json` sidecar. */
function MediaInfo({
  download,
  location,
  session,
  sidecarText,
}: {
  download: Readonly<{ url: string; name: string }>;
  location: FileLocation;
  session: RelaySession;
  sidecarText: string;
}) {
  const sidecar = parseImageSidecar(sidecarText);
  if (!sidecar) return null;
  return (
    <MediaSidebar
      channelId={location.repository.channelId ?? undefined}
      download={download}
      session={session}
      sidecar={sidecar}
    />
  );
}

export function FileView({
  file,
  files,
  repository,
  session,
  steps,
}: {
  file: RepoFile;
  files: readonly RepoFile[];
  repository: Repository;
  session: RelaySession;
  /** To the image or video before and after this one in its folder. */
  steps: MediaSteps;
}) {
  const name = fileName(file.path);
  const format = fileFormat(file.path);
  const video = format === "video" ? videoMimeForPath(file.path) : null;
  const image = format === "image" ? imageMimeForPath(file.path) : null;
  const sidecarPath = sidecarPathFor(file.path);
  const sidecarFile =
    image || video
      ? (files.find((candidate) => candidate.path === sidecarPath) ?? null)
      : null;
  const sidecarText = useText(repository, sidecarFile);
  const mediaRef = useRef<HTMLDivElement>(null);
  const box = useVisibleBox(mediaRef);
  const [aspect, setAspect] = useState<{ path: string; value: number } | null>(
    null,
  );
  const imageAspect = aspect?.path === file.path ? aspect.value : null;
  const location: FileLocation = {
    repository,
    imagePath: file.path,
    sidecarPath: sidecarFile ? sidecarPath : null,
  };
  const url = blobUrl(
    repository,
    file,
    video ?? image ?? "application/octet-stream",
  );
  const beside = Boolean(sidecarText);
  const fitted = (ratio: number | null) =>
    box && ratio
      ? {
          width: Math.round(
            beside
              ? box.height * ratio
              : Math.min(box.width, box.height * ratio),
          ),
        }
      : undefined;

  if (!image && !video)
    return (
      <div className={styles.fileView} data-testid="files-file">
        <FileContent
          download={url}
          name={name}
          resolveImage={(target) => {
            const path = relativePath(file.path, target);
            const found = path && files.find((item) => item.path === path);
            const type = found && imageMimeForPath(found.path);
            return found && type ? blobUrl(repository, found, type) : null;
          }}
          size={file.size}
          url={(type) => blobUrl(repository, file, type)}
        />
      </div>
    );
  return (
    <div className={styles.fileColumn}>
      {sidecarFile ? null : <FileToolbar download={url} name={name} />}
      <div
        className={styles.mediaView}
        data-beside={beside || undefined}
        data-testid="files-media"
      >
        <div className={styles.mediaBox} ref={mediaRef}>
          <SteppedMedia steps={steps}>
            {video ? (
              // biome-ignore lint/a11y/useMediaCaption: generated videos carry no captions
              <video
                className={styles.viewed}
                controls
                data-testid="files-video"
                onLoadedMetadata={(event) => {
                  const { videoWidth, videoHeight } = event.currentTarget;
                  if (videoWidth > 0 && videoHeight > 0)
                    setAspect({
                      path: file.path,
                      value: videoWidth / videoHeight,
                    });
                }}
                playsInline
                preload="metadata"
                src={url}
                style={fitted(imageAspect) ?? { width: box?.width }}
              />
            ) : (
              <img
                alt={name}
                className={styles.viewed}
                data-testid="files-image"
                onLoad={(event) => {
                  const { naturalHeight, naturalWidth } = event.currentTarget;
                  if (naturalWidth > 0 && naturalHeight > 0)
                    setAspect({
                      path: file.path,
                      value: naturalWidth / naturalHeight,
                    });
                }}
                src={url}
                style={fitted(imageAspect) ?? { visibility: "hidden" }}
              />
            )}
          </SteppedMedia>
        </div>
        {sidecarText ? (
          <MediaInfo
            download={{ url, name }}
            location={location}
            session={session}
            sidecarText={sidecarText}
          />
        ) : null}
      </div>
    </div>
  );
}
