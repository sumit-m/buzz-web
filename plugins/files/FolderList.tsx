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
  PlusIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { Field } from "../../src/shared/design-system/ui/Field";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import {
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { Select } from "../../src/shared/design-system/ui/Select";
import { NewAgentTile } from "../../src/bundled/agents/NewAgentTile";
import { ChannelMenu } from "./AccessMenu";
import {
  bindFolder,
  countItems,
  createFolder,
  deleteFolder,
  type Folder,
  listFolders,
  validFolderName,
} from "./folders";
import {
  ChannelChip,
  DeleteMenu,
  FolderPreview,
  ListCard,
  ListToolbar,
} from "./ListCards";
import { useAccessChannels, useChannelChip, useChannelName } from "./manage";
import { timeAgo } from "./RepoParts";
import { formatSize } from "./paths";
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
            message: error instanceof Error ? error.message : String(error),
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
  channelName,
  folder,
  onClose,
  onDeleted,
}: {
  channelName: (id: string) => string;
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
  const name = folder ? folderLabel(channelName(folder.channel), folder) : "";
  const what = count
    ? `${count.files} ${count.files === 1 ? "file" : "files"} (${formatSize(count.bytes)}) in ${name}`
    : `Everything in ${name}`;
  return (
    <Dialog
      size="compact"
      open={folder !== null}
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={`Delete ${folder?.name ?? ""}?`}
      description={`${what} ${count?.files === 1 ? "is" : "are"} deleted permanently. They can only be restored from a backup if one exists.`}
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
                setError(
                  failure instanceof Error ? failure.message : String(failure),
                );
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Deleting..." : "Delete folder"}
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
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <section
      aria-label="Create folder"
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
          Create folder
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
        description="Members of this channel can read, write and delete files in the folder."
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
          Create folder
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
  const [reload, setReload] = useState(0);
  const state = useFolders(reload, true);
  const folders = state.status === "ready" ? state.folders : [];
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Folder | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("changed");
  const channelName = useChannelName(session);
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
        {!creating && viewer ? (
          <MenuRoot>
            <MenuTrigger
              render={<NewAgentTile variant="button" label="New folder" />}
            />
            <MenuPopup align="end">
              <MenuItem onClick={() => setCreating(true)}>
                <PlusIcon size={16} aria-hidden="true" /> Create a new folder
              </MenuItem>
            </MenuPopup>
          </MenuRoot>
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
          Loading folders…
        </p>
      ) : state.status === "error" ? (
        <div role="alert">
          <p className="text-body">{state.message}</p>
          <Button onClick={refresh}>Retry</Button>
        </div>
      ) : !folders.length ? (
        <EmptyState
          icon={<FolderSimpleIcon />}
          title="No folders yet."
          description="Create a new folder to store and manage your files."
        />
      ) : (
        <>
          <ListToolbar<Sort>
            onQuery={setQuery}
            onSort={setSort}
            placeholder="Search folders"
            query={query}
            sort={sort}
            sorts={SORTS}
          />
          {shown.length ? (
            <div className={styles.repoGrid} data-testid="files-folders">
              {shown.map((folder) => {
                const held = contents(folder.summary);
                return (
                  <ListCard
                    actions={
                      folder.owner && folder.owner === viewer ? (
                        <>
                          <ChannelMenu
                            current={folder.channel}
                            label="Manage folder access"
                            title="Folder access channel"
                            session={session}
                            onPick={async (channelId) => {
                              await bindFolder(folder.name, channelId);
                              refresh();
                            }}
                          />
                          <DeleteMenu
                            label="Delete folder"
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
                        <ChannelChip {...channel(folder.channel)} />
                        {folder.writable ? null : (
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
                      folder.owner
                        ? `Made by ${ownerName(folder.owner)}`
                        : "Made on the server"
                    }
                    onOpen={() => open(folder.name)}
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
              No folders match “{query.trim()}”.
            </p>
          )}
        </>
      )}
      <DeleteFolderDialog
        channelName={channelName}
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
