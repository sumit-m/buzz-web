/** Edit and Regenerate from a generated image's sidebar: the request that
 * made it, loaded into the composer or sent again, saving to the repository
 * folder the file is in. Ported from 0.X's `useGeneratedImageActions.ts`;
 * the repository move is `plugins/files/Location.tsx`. */
import type { UploadedAttachment } from "../../src/features/relay/attachments";
import type { RelaySession } from "../../src/features/relay/session";
import { draftKey, getDraft, updateDraft } from "../composer/drafts";
import { withOutgoingTags } from "../composer/host";
import {
  type AgentPanel,
  composerPayload,
  composerTag,
  repoControl,
  setRepo,
  stateFromSidecar,
} from "../composer/state";
import {
  type ImageSidecar,
  regenerateSetup,
  uploadedFromSource,
} from "./sidecar";

type Publish = (
  session: RelaySession,
  message: import("../../src/features/conversation/contracts").OutgoingMessage,
) => Promise<string>;

export type Request = Readonly<{
  panel: AgentPanel;
  /** The agent's name, as the mention reads. */
  name: string;
  sidecar: ImageSidecar;
  prompt: string;
}>;

/** `repo` is where the file is saved (`<owner>/<repo>:<folder>`), so the
 * request made again saves there too. */
function panelState({ panel, sidecar }: Request, repo: string | null) {
  const origin = sidecar.origin;
  const { images, options } = origin
    ? regenerateSetup(origin)
    : { images: 0, options: { picks: {}, videos: 0 } };
  return stateFromSidecar(
    panel.composer,
    sidecar.values,
    repo,
    images,
    options,
  );
}

const sources = (sidecar: ImageSidecar) =>
  (sidecar.origin?.sources ?? []).map(uploadedFromSource);

/** Sends the request again, top level in the channel. `files` stand in for
 * the sidecar's uploads (a repository's `.sources/` copies). */
export function regenerate(
  publish: Publish,
  session: RelaySession,
  channelId: string,
  request: Request,
  repo: string | null = null,
  files: readonly UploadedAttachment[] = sources(request.sidecar),
) {
  const { panel, name, prompt } = request;
  const tag = composerTag(
    panel.harnessId,
    composerPayload(panelState(request, repo), panel.composer),
  );
  return withOutgoingTags([tag], () =>
    publish(session, {
      channelId,
      text: `@${name} ${prompt.replace(/\s+/g, " ").trim()}`,
      recipients: [panel.pubkey],
      references: [],
      attachments: files,
      picks: {},
    }),
  );
}

/** The composer an Edit goes to: the thread's while it is open, else the channel's. */
export function editTarget(channelId: string, threadRootId?: string) {
  for (const key of [
    ...(threadRootId ? [draftKey(channelId, threadRootId)] : []),
    draftKey(channelId),
  ])
    if (getDraft(key).commands) return key;
  return null;
}

const lastEdit = new Map<string, object>();

/**
 * Loads the request into the composer in place of what it held: the
 * mention, the prompt, the sources it started from and the panel set from
 * the sidecar. Returns why it can't, or null. `folder` is where the file
 * is saved, once a lookup finds it.
 */
export function edit(
  key: string,
  request: Request,
  folder: Promise<string | null> = Promise.resolve(null),
  files: readonly UploadedAttachment[] = sources(request.sidecar),
): string | null {
  const draft = getDraft(key);
  const commands = draft.commands;
  if (!commands)
    return "Open this conversation's message box first, then edit.";
  if (draft.text.trim() && !commands.clearText())
    return "Unable to change the message box right now.";
  if (draft.media.images.length || draft.media.videos) commands.detach();
  const { pubkey } = request.panel;
  updateDraft(key, (current) => ({
    states: new Map(current.states).set(pubkey, panelState(request, null)),
  }));
  // The folder arrives later. It lands only if this is still the last Edit
  // there and no folder was chosen meanwhile; attachments may have adjusted
  // the panel since.
  const mark = {};
  lastEdit.set(key, mark);
  void folder.then((repo) => {
    if (!repo || lastEdit.get(key) !== mark) return;
    if (!repoControl(request.panel.composer)) return;
    updateDraft(key, (current) => {
      const state = current.states.get(pubkey);
      return state && state.repo === null
        ? { states: new Map(current.states).set(pubkey, setRepo(state, repo)) }
        : {};
    });
  });
  if (files.length) commands.attach(files);
  commands.insertMention({ pubkey: request.panel.pubkey, name: request.name });
  commands.insertText(` ${request.prompt.replace(/\s+/g, " ").trim()}`);
  commands.focus();
  return null;
}
