/**
 * The Files page's Folders tab: a tile each, as repositories are drawn (name,
 * owner, the channel it's bound to), with the owner's shield (bind to another
 * channel) and delete. Folders are shared, unversioned directories on the
 * server (folders.ts).
 */
import { type ReactNode, useEffect, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  EyeIcon,
  FolderSimpleIcon,
  TrashIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { Field } from "../../src/shared/design-system/ui/Field";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import { Select } from "../../src/shared/design-system/ui/Select";
import { useMayCreate } from "../../web/app/creation";
import { NewButton } from "../shared/NewButton";
import { ChannelMenu } from "./AccessMenu";
import {
  bindFolder,
  countItems,
  createFolder,
  deleteFolder,
  type Folder,
  listFolders,
  validFolderName,
} from "../shared/file-server/folders";
import { ListToolbar, listCard } from "../shared/ListCard";
import {
  ChannelChip,
  DeleteMenu,
  FolderPreview,
  GONE_NOTE,
  GoneChip,
  ListCard,
} from "./ListCards";
import { useAccessChannels, useChannelChip } from "./manage";
import { timeAgo } from "../shared/time-ago";
import { DialogTitle } from "./RepoParts";
import { failureText, formatSize } from "../shared/file-server/paths";
import { useOwnerNames } from "./RepositoryList";
import styles from "./Files.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";

/** The Folders the viewer's channels have, read again on `reload`; with
 * `summary`, what each holds. */
export function useFolders(reload: number, summary = false) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; folders: readonly Folder[] }
    | { status: "error"; message: string }
  >({ status: "loading" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reload` reads again
  useEffect(() => {
    const controller = new AbortController();
    listFolders(controller.signal, summary).then(
      (folders) => setState({ status: "ready", folders }),
      (error) => {
        if (!controller.signal.aborted)
          setState({
            status: "error",
            message: failureText(error),
          });
      },
    );
    return () => controller.abort();
  }, [reload, summary]);
  return state;
}

/** "#research · data": a Folder is always named channel first. */
export function folderLabel(channelName: string, folder: Pick<Folder, "name">) {
  return `${channelName} · ${folder.name}`;
}

function DeleteFolderDialog({
  folder,
  onClose,
  onDeleted,
}: {
  folder: Folder | null;
  onClose(): void;
  onDeleted(): void;
}) {
  const [count, setCount] = useState<{ files: number; bytes: number }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    setCount(undefined);
    setError(undefined);
    if (!folder) return;
    let live = true;
    countItems(folder.name, "").then(
      (counted) => live && setCount(counted),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [folder]);
  const close = () => {
    if (!pending) onClose();
  };
  const inside = !count
    ? "the Folder and everything inside it"
    : count.files === 0
      ? "the Folder"
      : count.files === 1
        ? "the Folder and the 1 file inside it"
        : `the Folder and all ${count.files} files inside it`;
  return (
    <Dialog
      size="compact"
      open={folder !== null}
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={
        <DialogTitle icon={<TrashIcon size={18} aria-hidden="true" />}>
          Delete “{folder?.name ?? ""}”?
        </DialogTitle>
      }
      description={`This will permanently delete ${inside}. You cannot undo this action.`}
      actions={
        <>
          <Button type="button" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            data-zerox-confirm=""
            loading={pending}
            disabled={pending}
            onClick={async () => {
              if (!folder) return;
              setPending(true);
              setError(undefined);
              try {
                await deleteFolder(folder.name);
                onDeleted();
              } catch (failure) {
                setError(failureText(failure));
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Deleting…" : "Delete Folder"}
          </Button>
        </>
      }
    >
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/** As Create repository: a name and the channel whose members get access. */
function CreateFolderForm({
  onClose,
  onCreated,
  session,
}: {
  onClose(): void;
  onCreated(folder: Folder): void;
  session: RelaySession;
}) {
  const channels = useAccessChannels(session);
  const [name, setName] = useState("");
  const [channelId, setChannelId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const trimmed = name.trim();
  const invalid = trimmed !== "" && !validFolderName(trimmed);
  const create = async () => {
    setPending(true);
    setError(undefined);
    try {
      onCreated(await createFolder(trimmed, channelId));
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <section
      aria-label="Create Folder"
      className={styles.createForm}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || pending) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className={styles.createHead}>
        <h3>
          <FolderSimpleIcon size={20} aria-hidden="true" />
          Create Folder
        </h3>
        <IconButton
          aria-label="Close"
          size="sm"
          disabled={pending}
          icon={<XIcon size={16} aria-hidden="true" />}
          onClick={onClose}
        />
      </div>
      <Field
        label="Name"
        error={
          invalid
            ? "Letters, digits, dots, dashes and underscores, up to 64."
            : undefined
        }
      >
        <Input
          autoFocus
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Select
        label="Access channel"
        variant="field"
        placeholder="Select a channel"
        description="Members of this channel can read, write and delete files in the Folder."
        value={channelId}
        disabled={pending || !channels.length}
        groups={[
          {
            label: "Channels",
            options: channels.map((channel) => ({
              value: channel.id,
              label: `#${channel.name}`,
            })),
          },
        ]}
        onValueChange={setChannelId}
      />
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.createFoot}>
        <Button disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="prominent"
          loading={pending}
          disabled={pending || !trimmed || invalid || !channelId}
          onClick={() => void create()}
        >
          Create Folder
        </Button>
      </div>
    </section>
  );
}

type Sort = "changed" | "name" | "channel";
const SORTS = [
  { value: "changed", label: "Recently changed" },
  { value: "name", label: "Name" },
  { value: "channel", label: "Channel" },
] as const;

const changedAt = (folder: Folder) =>
  folder.summary?.modified ? Date.parse(folder.summary.modified) : 0;

/** "41 items · 312 MB", or that it is empty. */
function contents(summary: Folder["summary"]) {
  if (!summary) return null;
  if (!summary.files) return "Empty";
  return `${summary.files.toLocaleString()}${summary.more ? "+" : ""} ${
    summary.files === 1 ? "item" : "items"
  } · ${formatSize(summary.bytes)}`;
}

export function FolderList({
  heading,
  onCount,
  open,
  session,
  tint,
  viewer,
}: {
  /** The page's tabs. */
  heading: ReactNode;
  /** How many Folders the list shows, once known. */
  onCount(count: number): void;
  open(folder: string): void;
  session: RelaySession;
  /** The card tint of a channel. */
  tint(channel: string | null): number;
  viewer: string | undefined;
}) {
  const mayCreate = useMayCreate();
  const [reload, setReload] = useState(0);
  const state = useFolders(reload, true);
  const folders = state.status === "ready" ? state.folders : [];
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Folder | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("changed");
  const channel = useChannelChip(session);
  const ownerName = useOwnerNames(
    session,
    folders.flatMap((f) => (f.owner ? [f.owner] : [])),
  );
  const count = state.status === "ready" ? folders.length : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `onCount` is the page's setter
  useEffect(() => {
    if (count !== undefined) onCount(count);
  }, [count]);
  const refresh = () => setReload((n) => n + 1);
  const wanted = query.trim().toLowerCase();
  const shown = folders
    .filter(
      (folder) =>
        !wanted ||
        [folder.name, channel(folder.channel).name].some((text) =>
          text.toLowerCase().includes(wanted),
        ),
    )
    .sort(
      (a, b) =>
        (sort === "changed"
          ? changedAt(b) - changedAt(a)
          : sort === "channel"
            ? channel(a.channel).name.localeCompare(channel(b.channel).name)
            : 0) || a.name.localeCompare(b.name),
    );
  return (
    <div className={styles.listContent}>
      <div className={styles.listHead}>
        {heading}
        {!creating && viewer && mayCreate ? (
          <NewButton label="New Folder" onClick={() => setCreating(true)} />
        ) : null}
      </div>
      {creating ? (
        <CreateFolderForm
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            refresh();
          }}
          session={session}
        />
      ) : state.status === "loading" ? (
        <p className="text-body" role="status">
          <LoadingSpinner />
          Loading Folders…
        </p>
      ) : state.status === "error" ? (
        <div role="alert">
          <p className="text-body">{state.message}</p>
          <Button onClick={refresh}>Retry</Button>
        </div>
      ) : !folders.length ? (
        <EmptyState
          icon={<FolderSimpleIcon />}
          title="No Folders yet."
          description={
            mayCreate
              ? "Create a new Folder to store and manage your files."
              : "The Folders you can access appear here."
          }
        />
      ) : (
        <>
          <ListToolbar<Sort>
            onQuery={setQuery}
            onSort={setSort}
            placeholder="Search Folders"
            query={query}
            sort={sort}
            sorts={SORTS}
          />
          {shown.length ? (
            <div className={listCard.grid} data-testid="files-folders">
              {shown.map((folder) => {
                const held = contents(folder.summary);
                return (
                  <ListCard
                    actions={
                      folder.movable ? (
                        <>
                          <ChannelMenu
                            current={folder.channel}
                            label="Manage Folder access"
                            title="Folder access channel"
                            session={session}
                            onPick={async (channelId) => {
                              await bindFolder(folder.name, channelId);
                              refresh();
                            }}
                          />
                          <DeleteMenu
                            label="Delete Folder"
                            name={folder.name}
                            onDelete={() => setDeleting(folder)}
                          />
                        </>
                      ) : undefined
                    }
                    icon={<FolderSimpleIcon size={18} />}
                    key={folder.name}
                    meta={
                      <>
                        {folder.gone ? (
                          <GoneChip />
                        ) : (
                          <ChannelChip {...channel(folder.channel)} />
                        )}
                        {folder.writable || folder.gone ? null : (
                          <span className={styles.chip}>
                            <EyeIcon size={12} aria-hidden="true" />
                            Read only
                          </span>
                        )}
                        {held ? <span>{held}</span> : null}
                        {folder.summary?.modified ? (
                          <span>
                            Changed{" "}
                            {timeAgo(
                              Date.parse(folder.summary.modified) / 1000,
                            )}
                          </span>
                        ) : null}
                      </>
                    }
                    note={
                      folder.gone
                        ? GONE_NOTE
                        : folder.owner
                          ? `Created by ${ownerName(folder.owner)}`
                          : "Created on the server"
                    }
                    onOpen={folder.gone ? undefined : () => open(folder.name)}
                    tint={tint(folder.channel)}
                    title={folder.name}
                  >
                    {folder.summary ? (
                      <FolderPreview
                        folder={folder.name}
                        summary={folder.summary}
                      />
                    ) : null}
                  </ListCard>
                );
              })}
            </div>
          ) : (
            <p className={styles.note} role="status">
              No Folders match “{query.trim()}”.
            </p>
          )}
        </>
      )}
      <DeleteFolderDialog
        folder={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null);
          refresh();
        }}
      />
    </div>
  );
}
