/**
 * A generated file's repository button: where it is saved (repository and
 * folder), and a pick that moves it there, or copies a chat file that isn't
 * saved anywhere. Commits go to the relay as the signed-in user. Ported from
 * 0.X's `ImageRepoButton` and the move half of `useGeneratedImageActions.ts`.
 */
import { useMemo, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import { GitBranchIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import { type ImageSidecar, sidecarPathFor } from "../media/sidecar";
import { commit, commitAuthor, findLocation } from "./client";
import { fileName, folderLabel, folderOf } from "./paths";
import {
  candidateRepositories,
  type FileLocation,
  planRelocation,
  type Repository,
  repositoryId,
} from "./relocate";
import { useRepositories } from "./repositories";
import styles from "./Files.module.css";

export type LocationContext =
  | {
      kind: "chat";
      channelId: string;
      /** The message's file and sidecar uploads. */
      imageUrl: string;
      sidecarUrl: string | null;
      imageName: string;
    }
  | {
      kind: "repo";
      location: FileLocation;
      /** Follows the file after a move. */
      onMoved?: (location: FileLocation) => void;
    };

const LOOKUP_MS = 30_000;
const lookups = new Map<
  string,
  { at: number; found: Promise<FileLocation | null> }
>();

export function useFileLocation({
  context,
  session,
  sidecar,
  viewer,
}: {
  context: LocationContext;
  session: RelaySession;
  sidecar: ImageSidecar;
  viewer?: string | undefined;
}) {
  const all = useRepositories(session);
  const current = context.kind === "repo" ? context.location.repository : null;
  const channelId =
    context.kind === "chat" ? context.channelId : (current?.channelId ?? null);
  const repositories = useMemo(
    () =>
      candidateRepositories(all, {
        channelId,
        current,
        originRepo: sidecar.origin?.repo ?? null,
      }),
    [all, channelId, current, sidecar.origin?.repo],
  );
  const imageName =
    context.kind === "chat"
      ? (sidecar.values.name ?? context.imageName)
      : fileName(context.location.imagePath);
  const [moved, setMoved] = useState<FileLocation | null>(null);
  const [state, setState] = useState<
    | { status: "idle" | "looking" | "none" | "error" }
    | { status: "found"; location: FileLocation }
  >(
    context.kind === "repo"
      ? { status: "found", location: context.location }
      : { status: "idle" },
  );
  const key = `${imageName}|${repositories.map(repositoryId).join(",")}`;

  const lookup = (): Promise<FileLocation | null> => {
    if (moved) return Promise.resolve(moved);
    if (context.kind === "repo") return Promise.resolve(context.location);
    const kept = lookups.get(key);
    if (kept && Date.now() - kept.at < LOOKUP_MS) return kept.found;
    const found = findLocation(
      session,
      repositories,
      imageName,
      AbortSignal.timeout(60_000),
    );
    lookups.set(key, { at: Date.now(), found });
    found.catch(() => lookups.delete(key));
    return found;
  };
  const look = () => {
    if (state.status === "found" || state.status === "looking") return;
    setState({ status: "looking" });
    lookup().then(
      (location) =>
        setState(location ? { status: "found", location } : { status: "none" }),
      () => setState({ status: "error" }),
    );
  };

  const [moving, setMoving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const relocate = async (target: Repository, folder: string) => {
    setMoving(true);
    setNotice(null);
    try {
      const from = await lookup();
      const plan = planRelocation({
        attachments:
          context.kind === "chat"
            ? { imageUrl: context.imageUrl, sidecarUrl: context.sidecarUrl }
            : null,
        folder,
        imageName,
        location: from,
        sources: sidecar.origin?.sources ?? [],
        target,
      });
      if (!plan) {
        setNotice(from ? "It's already there" : "Nothing to copy from");
        return;
      }
      for (const step of plan.commits)
        await commit(session, step, {
          ...commitAuthor(session, viewer),
          channelId,
        });
      const { repository, imagePath } = plan.destination;
      const location: FileLocation = {
        repository,
        imagePath,
        sidecarPath:
          !from || from.sidecarPath ? sidecarPathFor(imagePath) : null,
      };
      lookups.set(key, { at: Date.now(), found: Promise.resolve(location) });
      setMoved(location);
      setState({ status: "found", location });
      setNotice(
        `${from ? "Moved" : "Copied"} to ${repository.name}: ${folderLabel(folder)}`,
      );
      if (context.kind === "repo") context.onMoved?.(location);
    } catch (error) {
      setNotice(
        `Couldn't move it: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setMoving(false);
    }
  };

  const location = moved ?? (state.status === "found" ? state.location : null);
  return {
    repositories,
    state,
    location,
    look,
    lookup,
    relocate,
    moving,
    notice,
  };
}

export type FileLocationActions = ReturnType<typeof useFileLocation>;

export function LocationButton({ actions }: { actions: FileLocationActions }) {
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<Record<string, string>>({});
  const { location, state } = actions;
  const where =
    state.status === "looking"
      ? "Finding the file…"
      : state.status === "error"
        ? "Couldn't look up the file"
        : location
          ? `${location.repository.name}: ${folderLabel(folderOf(location.imagePath))}`
          : state.status === "none"
            ? "Not saved to a repository"
            : "";
  const folderFor = (repository: Repository) =>
    folders[repositoryId(repository)] ??
    (location && repositoryId(location.repository) === repositoryId(repository)
      ? folderOf(location.imagePath)
      : "");
  if (!actions.repositories.length && !location) return null;
  return (
    <PopoverRoot
      open={open}
      onOpenChange={(next) => {
        if (next) actions.look();
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline-subtle"
            size="sm"
            shape="icon"
            aria-label="Repository location"
            title="Repository location"
            data-testid="media-info-repo"
            loading={actions.moving}
            disabled={actions.moving}
          >
            <GitBranchIcon size={16} aria-hidden="true" />
          </Button>
        }
      />
      <PopoverPopup side="bottom" align="start" sideOffset={6}>
        <p
          className={`text-caption ${styles.where}`}
          data-testid="media-info-repo-location"
        >
          {where}
        </p>
        <div className={styles.repoList}>
          {actions.repositories.map((repository) => {
            const id = repositoryId(repository);
            return (
              <form
                className={styles.repoRow}
                key={id}
                onSubmit={(event) => {
                  event.preventDefault();
                  const path = folderFor(repository).trim().replace(/^\/+/, "");
                  setOpen(false);
                  void actions.relocate(
                    repository,
                    path && !path.endsWith("/") ? `${path}/` : path,
                  );
                }}
              >
                <span className="text-body">{repository.name}</span>
                <input
                  aria-label={`Folder in ${repository.name}`}
                  className={`text-body ${styles.folderInput}`}
                  onChange={(event) =>
                    setFolders((all) => ({ ...all, [id]: event.target.value }))
                  }
                  placeholder="/"
                  value={folderFor(repository)}
                />
                <Button type="submit" variant="subtle" size="sm">
                  {location ? "Move here" : "Save here"}
                </Button>
              </form>
            );
          })}
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}
