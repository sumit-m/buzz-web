/**
 * One repository file: an image or video as wide as the free space, or as
 * tall as the visible pane when that is smaller, beside its info sidebar
 * when the folder holds its `.json` sidecar; text as text. Ported from 0.X's
 * `RepositoryImageView.tsx`. Edit and Regenerate go to a DM with the agent,
 * with the sources from the repository's `.sources/` copies, and save back to
 * the file's folder.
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
import { assetIndex, imageEntries, withEntries } from "../composer/handles";
import { edit, editTarget, regenerate } from "../media/actions";
import { useRequest } from "../media/GeneratedMessage";
import { parseImageSidecar, sidecarPathFor } from "../media/sidecar";
import { Sidebar } from "../media/Sidebar";
import { documentKind } from "../viewer/document";
import { DocumentView } from "../viewer/DocumentView";
import { blobUrl, readText } from "./client";
import { LocationButton, useFileLocation } from "./Location";
import { agentDirectMessage, sourcesFromRepository } from "./sources";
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

function MediaInfo({
  conversation,
  location,
  onMoved,
  open,
  scope,
  session,
  sidecarText,
  viewer,
}: {
  conversation: Conversation;
  location: FileLocation;
  onMoved(location: FileLocation): void;
  open: Navigation["open"];
  scope: NavigationScope | undefined;
  session: RelaySession;
  sidecarText: string;
  viewer: string | undefined;
}) {
  const sidecar = parseImageSidecar(sidecarText);
  if (!sidecar) return null;
  return (
    <MediaSidebar
      conversation={conversation}
      location={location}
      onMoved={onMoved}
      open={open}
      scope={scope}
      session={session}
      sidecar={sidecar}
      viewer={viewer}
    />
  );
}

function MediaSidebar({
  conversation,
  location,
  onMoved,
  open,
  scope,
  session,
  sidecar,
  viewer,
}: {
  conversation: Conversation;
  location: FileLocation;
  onMoved(location: FileLocation): void;
  open: Navigation["open"];
  scope: NavigationScope | undefined;
  session: RelaySession;
  sidecar: NonNullable<ReturnType<typeof parseImageSidecar>>;
  viewer: string | undefined;
}) {
  const channelId = location.repository.channelId;
  const media = (url: string) =>
    session.media(url, undefined, channelId ?? undefined);
  const { panels, agents, request } = useRequest(session, sidecar, undefined);
  const actions = useFileLocation({
    context: { kind: "repo", location, onMoved },
    session,
    sidecar,
    viewer,
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const index = withEntries(
    assetIndex([...panels.values()].map((panel) => panel.composer)),
    imageEntries(
      (sidecar.origin?.sources ?? []).map((item) => media(item.url) ?? ""),
      "source",
    ),
  );
  const saved = repoValueFor(actions.location ?? location);
  const more = <LocationButton actions={actions} />;
  const ready = request && scope;
  const failed = (what: string) => (error: unknown) =>
    setNotice(
      `Couldn't ${what}: ${error instanceof Error ? error.message : String(error)}`,
    );
  /** The DM with the request's agent and the sources uploaded there. */
  const inDirectMessage = async (agent: string, signal: AbortSignal) => {
    const dm = await agentDirectMessage(session, agent, signal);
    const files = await sourcesFromRepository(
      session,
      location.repository,
      sidecar.origin?.sources ?? [],
      dm,
      signal,
    );
    return { dm, files };
  };
  return (
    <Sidebar
      actions={
        ready
          ? {
              busy,
              notice: actions.notice ?? notice,
              more,
              edit: () => {
                setBusy(true);
                setNotice(null);
                const signal = AbortSignal.timeout(60_000);
                inDirectMessage(request.panel.pubkey, signal)
                  .then(({ dm, files }) => {
                    void open({
                      version: 1,
                      kind: "conversation",
                      scope,
                      channelId: dm,
                    });
                    // The DM's composer registers once it mounts.
                    const started = Date.now();
                    const attempt = () => {
                      const key = editTarget(dm);
                      if (key) {
                        const why = edit(key, request, saved, files);
                        if (why) setNotice(why);
                      } else if (Date.now() - started < 8000)
                        setTimeout(attempt, 200);
                    };
                    setTimeout(attempt, 200);
                  })
                  .catch(failed("edit"))
                  .finally(() => setBusy(false));
              },
              regenerate: () => {
                setBusy(true);
                setNotice(null);
                const signal = AbortSignal.timeout(60_000);
                inDirectMessage(request.panel.pubkey, signal)
                  .then(({ dm, files }) =>
                    regenerate(
                      (relay, outgoing) =>
                        conversation.publish(relay, outgoing),
                      session,
                      dm,
                      request,
                      saved,
                      files,
                    ),
                  )
                  .then(() =>
                    setNotice(`Regenerating in your DM with ${request.name}`),
                  )
                  .catch(failed("regenerate"))
                  .finally(() => setBusy(false));
              },
            }
          : { busy, notice: actions.notice ?? notice, more }
      }
      agents={agents}
      index={index}
      media={media}
      sidecar={sidecar}
    />
  );
}

export function FileView({
  conversation,
  file,
  files,
  onMoved,
  open,
  repository,
  scope,
  session,
  viewer,
}: {
  conversation: Conversation;
  file: RepoFile;
  files: readonly RepoFile[];
  onMoved(location: FileLocation): void;
  open: Navigation["open"];
  repository: Repository;
  scope: NavigationScope | undefined;
  session: RelaySession;
  viewer: string | undefined;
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
          location={location}
          onMoved={onMoved}
          open={open}
          scope={scope}
          session={session}
          sidecarText={sidecarText}
          viewer={viewer}
        />
      ) : null}
    </div>
  );
}
