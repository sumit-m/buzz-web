/**
 * Save on a generated image or video in a conversation: the picker the
 * message box has (the channel's repositories and Folders, then a folder in
 * one), read when it opens.
 */
import { useEffect, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import { FolderSimpleIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import { type Repository, RepoPicker } from "../shared/RepoPicker";
import { listFolders } from "../shared/file-server/folders";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { parseSaveTarget, type SaveTarget } from "./save";

type Places = Readonly<{
  repositories: readonly Repository[];
  folders: readonly string[];
}>;

/** The channel's repositories and Folders, read while `wanted`. */
function usePlaces(session: RelaySession, channelId: string, wanted: boolean) {
  const [places, setPlaces] = useState<Places | null>(null);
  useEffect(() => {
    if (!wanted) return;
    setPlaces(null);
    const controller = new AbortController();
    void Promise.all([
      session.repositories.home(channelId, controller.signal).then(
        (home) =>
          home.status === "home"
            ? home.repositories.map(({ owner, dtag, name }) => ({
                owner,
                dtag,
                name: name || dtag,
              }))
            : [],
        () => [],
      ),
      listFolders(controller.signal).then(
        (all) =>
          all
            .filter((folder) => folder.channel === channelId)
            .map((folder) => folder.name),
        () => [],
      ),
    ]).then(([repositories, folders]) => {
      if (!controller.signal.aborted) setPlaces({ repositories, folders });
    });
    return () => controller.abort();
  }, [session, channelId, wanted]);
  return places;
}

export function SaveMenu({
  busy,
  channelId,
  onPick,
  session,
}: {
  busy: boolean;
  channelId: string;
  /** The chosen place, and how it reads: `art: img/` or `shared/img/`. */
  onPick(target: SaveTarget, label: string): void;
  session: RelaySession;
}) {
  const [open, setOpen] = useState(false);
  const places = usePlaces(session, channelId, open);
  const label = "Save to a repository or Folder";
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline-subtle"
            size="sm"
            shape="icon"
            aria-label={label}
            title={label}
            data-testid="media-info-save"
            loading={busy}
            disabled={busy}
          >
            <FolderSimpleIcon size={16} aria-hidden="true" />
          </Button>
        }
      />
      <PopoverPopup side="top" align="start" sideOffset={6} data-agent-panel="">
        {places ? (
          <RepoPicker
            folders={places.folders}
            onPick={(value) => {
              const target = parseSaveTarget(value);
              if (!target) return;
              setOpen(false);
              onPick(
                target,
                target.kind === "folder"
                  ? `${target.name}/${target.folder}`
                  : `${places.repositories.find((r) => r.dtag === target.dtag)?.name ?? target.dtag}: ${target.folder || "/"}`,
              );
            }}
            repositories={places.repositories}
            session={session}
          />
        ) : (
          <p className="text-body" role="status">
            <LoadingSpinner />
            Loading…
          </p>
        )}
      </PopoverPopup>
    </PopoverRoot>
  );
}
