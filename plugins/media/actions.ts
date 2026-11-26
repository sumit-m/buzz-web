/** Edit and Regenerate from a generated image's sidebar: the request that
 * made it, loaded into the composer or sent again. Ported from 0.X's
 * `useGeneratedImageActions.ts`, without the repository move (phase 7). */
import type { RelaySession } from "../../src/features/relay/session";
import { draftKey, getDraft, updateDraft } from "../composer/drafts";
import { withOutgoingTags } from "../composer/host";
import {
  type AgentPanel,
  composerPayload,
  composerTag,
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

function panelState({ panel, sidecar }: Request) {
  const origin = sidecar.origin;
  const { images, options } = origin
    ? regenerateSetup(origin)
    : { images: 0, options: { picks: {}, videos: 0 } };
  // Where the file was saved needs a repository lookup (phase 7), so a
  // request made again isn't saved anywhere yet.
  return stateFromSidecar(
    panel.composer,
    sidecar.values,
    null,
    images,
    options,
  );
}

const sources = (sidecar: ImageSidecar) =>
  (sidecar.origin?.sources ?? []).map(uploadedFromSource);

/** Sends the request again, top level in the channel. */
export function regenerate(
  publish: Publish,
  session: RelaySession,
  channelId: string,
  request: Request,
) {
  const { panel, name, prompt } = request;
  const tag = composerTag(
    panel.harnessId,
    composerPayload(panelState(request), panel.composer),
  );
  return withOutgoingTags([tag], () =>
    publish(session, {
      channelId,
      text: `@${name} ${prompt.replace(/\s+/g, " ").trim()}`,
      recipients: [panel.pubkey],
      references: [],
      attachments: sources(request.sidecar),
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

/**
 * Loads the request into an empty composer: the mention, the prompt, the
 * sources it started from and the panel set from the sidecar. Returns why it
 * can't, or null.
 */
export function edit(key: string, request: Request): string | null {
  const draft = getDraft(key);
  const commands = draft.commands;
  if (!commands) return "Open the message box to edit this";
  if (draft.text.trim() || draft.media.images.length || draft.media.videos)
    return "Empty the message box first, then Edit";
  updateDraft(key, (current) => ({
    states: new Map(current.states).set(
      request.panel.pubkey,
      panelState(request),
    ),
  }));
  const files = sources(request.sidecar);
  if (files.length) commands.attach(files);
  commands.insertMention({ pubkey: request.panel.pubkey, name: request.name });
  commands.insertText(` ${request.prompt.replace(/\s+/g, " ").trim()}`);
  commands.focus();
  return null;
}
