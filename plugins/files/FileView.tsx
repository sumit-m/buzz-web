/**
 * One repository file: an image or video as wide as the free space, or as
 * tall as the visible pane when that is smaller, beside its info sidebar
 * when the folder holds its `.json` sidecar; text as text. Ported from 0.X's
 * `RepositoryImageView.tsx`. Edit and Regenerate (MediaSidebar.tsx) take
 * the sources from the repository's `.sources/` copies and save back to the
 * file's folder.
 */
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Conversation } from "../../src/features/conversation/service";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import type { RelaySession } from "../../src/features/relay/session";
import { parseImageSidecar, sidecarPathFor } from "../media/sidecar";
import { documentKind } from "../viewer/document";
import { DocumentView } from "../viewer/DocumentView";
import { blobUrl, readText } from "./client";
import { MediaSidebar } from "./MediaSidebar";
import { sourcesFromRepository } from "./sources";
import {
  fileName,
  formatSize,
  imageMimeForPath,
  type RepoFile,
  videoMimeForPath,
} from "./paths";
import { type FileLocation, type Repository, repoValueFor } from "./relocate";
import styles from "./Files.module.css";

/** Below the media, matching the page's padding. */
const BOTTOM_PADDING_PX = 24;
const TEXT_BYTES = 1024 * 1024;
const TEXT_PATH =
  /\.(json|md|markdown|txt|ya?ml|toml|csv|tsv|html?|css|[cm]?[jt]sx?|py|rs|go|sh|xml|svg|ini|cfg|log)$/i;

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

function useText(repository: Repository, file: RepoFile | null) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    setText(null);
    if (!file) return;
    let live = true;
    void readText(repository, file).then(
      (value) => live && setText(value),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [repository, file]);
  return text;
}

/** A repository file's sidebar: Edit and Regenerate save back to the file's
 * folder, with the sources from the repository's `.sources/` copies. */
function MediaInfo({
  conversation,
  download,
  location,
  open,
  scope,
  session,
  sidecarText,
}: {
  conversation: Conversation;
  download: Readonly<{ url: string; name: string }>;
  location: FileLocation;
  open: Navigation["open"];
  scope: NavigationScope | undefined;
  session: RelaySession;
  sidecarText: string;
}) {
  const sidecar = parseImageSidecar(sidecarText);
  if (!sidecar) return null;
  return (
    <MediaSidebar
      channelId={location.repository.channelId ?? undefined}
      conversation={conversation}
      download={download}
      open={open}
      saved={repoValueFor(location)}
      scope={scope}
      session={session}
      sidecar={sidecar}
      sourcesIn={(dm, signal) =>
        sourcesFromRepository(
          session,
          location.repository,
          sidecar.origin?.sources ?? [],
          dm,
          signal,
        )
      }
    />
  );
}

export function FileView({
  conversation,
  file,
  files,
  open,
  repository,
  scope,
  session,
}: {
  conversation: Conversation;
  file: RepoFile;
  files: readonly RepoFile[];
  open: Navigation["open"];
  repository: Repository;
  scope: NavigationScope | undefined;
  session: RelaySession;
}) {
  const name = fileName(file.path);
  const video = videoMimeForPath(file.path);
  const image = imageMimeForPath(file.path);
  const document = documentKind(file.path, undefined);
  const sidecarPath = sidecarPathFor(file.path);
  const sidecarFile =
    image || video
      ? (files.find((candidate) => candidate.path === sidecarPath) ?? null)
      : null;
  const sidecarText = useText(repository, sidecarFile);
  const text = useText(
    repository,
    !image && !video && file.size <= TEXT_BYTES && TEXT_PATH.test(file.path)
      ? file
      : null,
  );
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
  const fitted = (ratio: number | null) =>
    box && ratio
      ? { width: Math.round(Math.min(box.width, box.height * ratio)) }
      : undefined;

  if (!image && !video)
    return (
      <div className={styles.fileView} data-testid="files-file">
        {text !== null && document ? (
          <DocumentView
            download={url}
            kind={document}
            name={name}
            text={text}
          />
        ) : text !== null ? (
          <pre className={`text-code ${styles.code}`}>{text}</pre>
        ) : (
          <p className="text-body">
            {TEXT_PATH.test(file.path) && file.size <= TEXT_BYTES
              ? "Loading…"
              : `A binary file, or text too large to show (${formatSize(file.size)}).`}{" "}
            <a className={styles.link} download={name} href={url}>
              Download
            </a>
          </p>
        )}
      </div>
    );
  return (
    <div className={styles.mediaView} data-testid="files-media">
      <div className={styles.mediaBox} ref={mediaRef}>
        {video ? (
          // biome-ignore lint/a11y/useMediaCaption: generated videos carry no captions
          <video
            className={styles.viewed}
            controls
            data-testid="files-video"
            onLoadedMetadata={(event) => {
              const { videoWidth, videoHeight } = event.currentTarget;
              if (videoWidth > 0 && videoHeight > 0)
                setAspect({ path: file.path, value: videoWidth / videoHeight });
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
      </div>
      {sidecarText ? (
        <MediaInfo
          conversation={conversation}
          download={{ url, name }}
          location={location}
          open={open}
          scope={scope}
          session={session}
          sidecarText={sidecarText}
        />
      ) : null}
    </div>
  );
}
