/**
 * The panel above the composer while the draft addresses an agent that
 * publishes one: mode toggle, menus, tiles for the prompt's `@handles`, and
 * a send error. Each channel starts from its last request.
 */
import { useEffect, useMemo, useState } from "react";
import type { ComposerAccessoryProps } from "../../src/features/conversation/contracts";
import type { RelaySession } from "../../src/features/relay/session";
import { HandleTile } from "./Assets";
import { ModeToggle, PanelControls, type Repository } from "./Controls";
import {
  type Draft,
  draftKey,
  type DraftMedia,
  getDraft,
  setActiveState,
  updateDraft,
  useDraft,
} from "./drafts";
import {
  type AssetIndex,
  assetIndex,
  findHandles,
  imageEntries,
  uniqueHandles,
  withEntries,
} from "./handles";
import { loadMemory } from "./memory";
import { usePanels } from "./panels";
import {
  type ComposerSpec,
  controlShown,
  followAttachments,
  initialPanelState,
  repoControl,
  resolvePanel,
  type ComposerPanelState,
} from "./state";
import styles from "./Panel.module.css";

/** The addressed agent's own name never counts as a handle. */
export const skipNames = (draft: Draft) => [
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

  // First mention in this composer: the channel's last request.
  useEffect(() => {
    if (!spec || !pubkey || !harnessId || getDraft(key).states.has(pubkey))
      return;
    const initial = followAttachments(
      initialPanelState(spec, loadMemory(channelId, harnessId)),
      spec,
      getDraft(key).media.images.length,
      getDraft(key).media.videos,
    );
    updateDraft(key, (current) => ({
      states: new Map(current.states).set(pubkey, initial),
    }));
  }, [key, channelId, spec, pubkey, harnessId]);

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

  if (!target || !spec || !state) return null;
  const index = shownIndex(spec, state, media);
  const handles = uniqueHandles(findHandles(draft.text, skipNames(draft)));
  const change = (next: ComposerPanelState) => setActiveState(key, next);
  const insert = (text: string) => {
    const commands = getDraft(key).commands;
    if (!commands) return;
    const before = getDraft(key).text;
    commands.insertText(`${before && !/\s$/.test(before) ? " " : ""}${text} `);
    commands.focus();
  };
  return (
    <fieldset className={styles.panel} data-testid="composer-panel">
      <legend className="sr-only">{`${target.panel.label} settings`}</legend>
      <div className={styles.row}>
        <ModeToggle onChange={change} spec={spec} state={state} />
        <PanelControls
          media={media}
          onChange={change}
          onInsert={insert}
          onMenuOpen={refresh}
          repositories={repositories}
          spec={spec}
          state={state}
        />
      </div>
      {handles.length > 0 ? (
        <div className={styles.tiles}>
          {handles.map((handle) => (
            <HandleTile
              entry={index.get(handle.toLowerCase())}
              handle={handle}
              key={handle.toLowerCase()}
            />
          ))}
        </div>
      ) : null}
      {draft.error ? (
        <p className={`text-caption ${styles.error}`} role="alert">
          {draft.error}
        </p>
      ) : null}
    </fieldset>
  );
}
