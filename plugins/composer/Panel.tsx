/**
 * The panel above the composer while the draft addresses an agent that
 * publishes one: mode toggle, menus and a send error. Tiles for the prompt's
 * `@handles` and Insert on attached images join the composer's attachment
 * strip (web/app/composer-strip.ts), as 0.X shows them. Each channel starts
 * from its last request.
 */
import { useEffect, useMemo, useState } from "react";
import { setComposerStrip, stripKey } from "../../web/app/composer-strip";
import type { ComposerAccessoryProps } from "../../src/features/conversation/contracts";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { listFolders } from "../shared/file-server/folders";
import { HandleTile } from "./HandleTile";
import { ModeToggle, PanelControls, type Repository } from "./Controls";
import {
  type Draft,
  draftKey,
  type DraftMedia,
  getDraft,
  setActiveState,
  updateDraft,
  useDraft,
} from "../shared/generated/drafts";
import {
  type AssetIndex,
  assetIndex,
  findHandles,
  IMAGES_CONTROL,
  imageEntries,
  uniqueHandles,
  withEntries,
  handleRanges,
} from "../shared/generated/handles";
import { loadMemory } from "./memory";
import { usePanels } from "../shared/generated/panels";
import {
  type ComposerSpec,
  controlShown,
  followAttachments,
  imageRules,
  initialPanelState,
  repoControl,
  resolvePanel,
  type ComposerPanelState,
} from "../shared/generated/state";
import styles from "./Panel.module.css";

/** The addressed agent's own name never counts as a handle. */
export const skipNames = (draft: Pick<Draft, "recipients" | "active">) => [
  ...draft.recipients.map((recipient) => recipient.name),
  ...(draft.active ? [draft.active.name] : []),
];

/** Menus the current picks hide (Character on FLUX 2) leave the index too. */
export function shownIndex(
  spec: ComposerSpec,
  state: ComposerPanelState,
  media: DraftMedia,
): AssetIndex {
  const resolved = resolvePanel(state, spec);
  const shown = {
    ...spec,
    controls: spec.controls.filter((control) =>
      controlShown(control, resolved),
    ),
  };
  return withEntries(
    assetIndex([shown]),
    imageEntries(
      media.images.map((image) => image.thumb),
      "Attached",
    ),
  );
}

/** Puts `text` into the prompt at the caret, spaced from what's before. */
function insertPrompt(key: string, text: string) {
  const { commands, text: before } = getDraft(key);
  if (!commands) return;
  commands.insertText(`${before && !/\s$/.test(before) ? " " : ""}${text} `);
  commands.focus();
}

/** Takes `handle` out of the prompt, one range at a time from the end, so the
 * rest of the draft keeps its formatting, links, mentions and undo. */
function removeHandle(key: string, handle: string) {
  const current = getDraft(key);
  const commands = current.commands;
  if (!commands) return;
  const ranges = handleRanges(
    current.text,
    current.prose,
    handle,
    current.recipients.map((recipient) => recipient.name),
  );
  for (const range of ranges.reverse())
    if (!commands.replaceText(range.start, range.end, "")) break;
  commands.focus();
}

function useRepositories(
  session: RelaySession,
  channelId: string,
  wanted: boolean,
): readonly Repository[] {
  const [repositories, setRepositories] = useState<readonly Repository[]>([]);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const show = (home: ReturnType<typeof session.repositories.peekHome>) => {
      if (home?.status === "home")
        setRepositories(
          home.repositories.map(({ owner, dtag, name }) => ({
            owner,
            dtag,
            name: name || dtag,
          })),
        );
    };
    show(session.repositories.peekHome(channelId));
    session.repositories
      .home(channelId, controller.signal)
      .then(show)
      .catch(() => {});
    return () => controller.abort();
  }, [session, channelId, wanted]);
  return repositories;
}

/** Whether `channelId` is a DM (unknown until the channel list loads). */
function useIsDirectMessage(session: RelaySession, channelId: string) {
  const list = useChannelList(session.channels);
  return (
    list.status === "ready" &&
    (list.channels as readonly { id: string; channelType?: string }[]).some(
      (channel) => channel.id === channelId && channel.channelType === "dm",
    )
  );
}

/** The names of the Folders bound to `channelId`. */
function useChannelFolders(channelId: string, wanted: boolean) {
  const [folders, setFolders] = useState<readonly string[]>([]);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    listFolders(controller.signal)
      .then((all) =>
        setFolders(
          all
            .filter((folder) => folder.channel === channelId)
            .map((folder) => folder.name),
        ),
      )
      .catch(() => {});
    return () => controller.abort();
  }, [channelId, wanted]);
  return folders;
}

export function PanelAccessory({
  session,
  channelId,
  threadRootId,
}: ComposerAccessoryProps) {
  const key = draftKey(channelId, threadRootId);
  const draft = useDraft(key);
  const { panels, refresh } = usePanels(session);
  const target = useMemo(() => {
    for (const recipient of draft.recipients) {
      const panel = panels.get(recipient.pubkey);
      if (panel) return { panel, name: recipient.name };
    }
    return undefined;
  }, [draft.recipients, panels]);

  useEffect(() => {
    const current = getDraft(key).active;
    if (current?.panel === target?.panel && current?.name === target?.name)
      return;
    updateDraft(key, { active: target });
  }, [key, target]);

  const spec = target?.panel.composer;
  const pubkey = target?.panel.pubkey;
  const harnessId = target?.panel.harnessId;
  const state = pubkey ? draft.states.get(pubkey) : undefined;
  const { media } = draft;

  // A mention starts from the channel's last request's settings (never its
  // prompt); after a send, which keeps the mention, from the one just sent.
  const missing = !!pubkey && !draft.states.has(pubkey);
  const direct = useIsDirectMessage(session, channelId);
  useEffect(() => {
    if (!missing || !spec || !pubkey || !harnessId) return;
    const remembered = loadMemory(channelId, harnessId);
    // A DM saves nowhere: it has no repositories or Folders.
    const saved =
      remembered && direct ? { ...remembered, repo: null } : remembered;
    const initial = followAttachments(
      initialPanelState(spec, saved),
      spec,
      getDraft(key).media.images.length,
      getDraft(key).media.videos,
    );
    // Picks kept from before a channel switch may have come back since this
    // render: those win.
    updateDraft(key, (current) =>
      current.states.has(pubkey)
        ? {}
        : { states: new Map(current.states).set(pubkey, initial) },
    );
  }, [key, channelId, spec, pubkey, harnessId, missing, direct]);

  // The channel list can load after the settings did.
  useEffect(() => {
    if (direct && state?.repo) setActiveState(key, { ...state, repo: null });
  }, [key, direct, state]);

  // Attachments drive Auto, the image limit and (in a file with one) the mode.
  useEffect(() => {
    if (!spec || !state) return;
    if (state.images === media.images.length && state.videos === media.videos)
      return;
    setActiveState(
      key,
      followAttachments(state, spec, media.images.length, media.videos),
    );
  }, [key, spec, state, media]);

  const repositories = useRepositories(
    session,
    channelId,
    !!spec && !!repoControl(spec),
  );
  const folders = useChannelFolders(channelId, !!spec && !!repoControl(spec));

  // The prompt's asset handles as tiles beside the files (attached images
  // are there already), and Insert on images while the model takes them.
  // Rebuilt only when the handles, the picks or the files change, not on
  // every keystroke.
  const handles = uniqueHandles(findHandles(draft.text, skipNames(draft))).join(
    "\n",
  );
  useEffect(() => {
    const strip = stripKey(channelId, threadRootId);
    if (!spec || !state) {
      setComposerStrip(strip, null);
      return;
    }
    const index = shownIndex(spec, state, media);
    const tiles = (handles ? handles.split("\n") : []).flatMap((handle) => {
      const entry = index.get(handle.toLowerCase());
      if (entry?.control === IMAGES_CONTROL) return [];
      return [
        {
          key: handle.toLowerCase(),
          node: (
            <HandleTile
              entry={entry}
              handle={handle}
              onRemove={() => removeHandle(key, handle)}
            />
          ),
        },
      ];
    });
    setComposerStrip(strip, {
      tiles,
      insert: imageRules(state, spec).refs
        ? (id) => {
            const at = getDraft(key).media.images.findIndex(
              (image) => image.id === id,
            );
            if (at >= 0) insertPrompt(key, `@image${at + 1}`);
          }
        : undefined,
    });
  }, [channelId, threadRootId, key, spec, state, media, handles]);
  useEffect(
    () => () => setComposerStrip(stripKey(channelId, threadRootId), null),
    [channelId, threadRootId],
  );

  if (!target || !spec || !state) return null;
  const change = (next: ComposerPanelState) => setActiveState(key, next);
  return (
    <fieldset className={styles.panel} data-testid="composer-panel">
      <legend className="sr-only">{`${target.panel.label} settings`}</legend>
      <div className={styles.row}>
        <ModeToggle onChange={change} spec={spec} state={state} />
        <PanelControls
          folders={folders}
          media={media}
          onChange={change}
          onInsert={(text) => insertPrompt(key, text)}
          onMenuOpen={refresh}
          repositories={repositories}
          session={session}
          spec={spec}
          state={state}
        />
      </div>
      {draft.error ? (
        <p className={`text-caption ${styles.error}`} role="alert">
          {draft.error}
        </p>
      ) : null}
    </fieldset>
  );
}
