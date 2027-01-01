/**
 * Image and video settings for agents that publish a panel on the relay
 * (mage, imagine): the browser counterpart of 0.X's harness panel. The host
 * hands each contribution part of the draft, so five contributions share
 * `drafts.ts`:
 * - a toolbar tool that draws nothing: recipients, commands, attachments;
 * - an annotator: the draft's text, and marks on unknown `@handles`;
 * - the accessory above the composer: the panel itself;
 * - an `@` suggestion supplement: the agent's assets;
 * - a send gate: refuses what the panel can't send, and republishes the
 *   message with the hidden `["buzz-composer", harness, json]` tag.
 */
import { sentence } from "../shared/sentence";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type {
  ComposerAnnotatorProps,
  ComposerCompletionProps,
  ComposerToolProps,
} from "../../src/features/conversation/contracts";
import type { PluginModule } from "../../src/plugins/api";
import { AssetThumb, assetSubtitle } from "../shared/generated/Assets";
import {
  activeState,
  draftKey,
  type DraftMedia,
  getDraft,
  type Recipient,
  updateDraft,
  useDraft,
} from "../shared/generated/drafts";
import {
  findHandles,
  handleQueryAtEnd,
  IMAGES_CONTROL,
  matchAssets,
} from "../shared/generated/handles";
import {
  attachUploaded,
  detachAll,
  useDraftMedia,
  videoLengths,
  publishHeld,
} from "./host";
import { saveMemory } from "./memory";
import { shownIndex, skipNames, PanelAccessory } from "./Panel";
import {
  composerPayload,
  composerTag,
  followAttachments,
  sendBlockReason,
  toSavedState,
} from "../shared/generated/state";

function DraftWatcher(props: ComposerToolProps) {
  const { session, scope, channelId, threadRootId } = props;
  const key = draftKey(channelId, threadRootId);
  useDraft(key);
  const latest = useRef(props);
  latest.current = props;
  const heard = props.audience?.recipients;
  const recipients = useMemo(() => {
    const all = new Map<string, Recipient>();
    for (const person of [...props.recipients, ...(heard ?? [])])
      all.set(person.pubkey, person);
    return [...all.values()];
  }, [props.recipients, heard]);
  useEffect(() => {
    const current = getDraft(key).recipients;
    if (
      current.length === recipients.length &&
      current.every(
        (person, at) =>
          person.pubkey === recipients[at]?.pubkey &&
          person.name === recipients[at]?.name,
      )
    )
      return;
    updateDraft(key, { recipients });
  }, [key, recipients]);
  useEffect(() => {
    updateDraft(key, {
      commands: {
        insertText: (text) => latest.current.insertText(text),
        insertMention: (recipient) => latest.current.insertMention(recipient),
        focus: () => latest.current.focus(),
        attach: (files) => {
          const { session, scope, channelId, threadRootId } = latest.current;
          attachUploaded(session, scope, channelId, threadRootId, files);
        },
        clearText: () => latest.current.clearText?.() ?? false,
        replaceText: (start, end, text) =>
          latest.current.replaceText?.(start, end, text) ?? false,
        detach: () => {
          const { session, scope, channelId, threadRootId } = latest.current;
          detachAll(session, scope, channelId, threadRootId);
        },
      },
    });
    return () => updateDraft(key, { commands: undefined });
  }, [key]);
  const onMedia = useCallback(
    (media: DraftMedia) => updateDraft(key, { media }),
    [key],
  );
  useDraftMedia(session, scope, channelId, threadRootId, onMedia);
  return null;
}

function TextWatcher({
  channelId,
  threadRootId,
  observation,
  publish,
}: ComposerAnnotatorProps) {
  const key = draftKey(channelId, threadRootId);
  const draft = useDraft(key);
  useEffect(() => {
    updateDraft(key, { text: observation.text, prose: observation.prose });
  }, [key, observation.text, observation.prose]);
  const state = activeState(draft);
  const { media, recipients, active } = draft;
  const spec = active?.panel.composer;
  // Keyed on the parts of the draft the marks use: the draft's own copy of
  // the text changing must not mark the same text again.
  useEffect(() => {
    if (!spec || !state) return;
    const index = shownIndex(spec, state, media);
    const agent = active?.panel.label ?? "This agent";
    // 0.X's colours: known handles yellow, unknown grey; an attached image's
    // reference as a pill with its thumbnail.
    const marks = findHandles(
      observation.text,
      skipNames({ recipients, active }),
    )
      .filter((span) =>
        observation.prose.some(
          (run) => run.start <= span.start && span.end <= run.end,
        ),
      )
      .map((span) => {
        const entry = index.get(span.handle.toLowerCase());
        const image = entry?.control === IMAGES_CONTROL ? entry.option : null;
        return {
          start: span.start,
          end: span.end,
          text: observation.text.slice(span.start, span.end),
          label: entry
            ? entry.option.label
            : `${agent} has no asset @${span.handle}`,
          kind: "handle" as const,
          known: !!entry,
          ...(image?.image ? { image: image.image, display: image.label } : {}),
        };
      });
    const withdraw = publish(marks);
    return withdraw || undefined;
  }, [observation, publish, spec, state, media, recipients, active]);
  return null;
}

function AssetSuggestions({
  channelId,
  threadRootId,
  query,
  publish,
}: ComposerCompletionProps) {
  const draft = useDraft(draftKey(channelId, threadRootId));
  const state = activeState(draft);
  const spec = draft.active?.panel.composer;
  useEffect(() => {
    if (!spec || !state) return;
    const matches = matchAssets(
      query.query,
      shownIndex(spec, state, draft.media),
    );
    // Only the agent's assets: people and agents leave the menu.
    const withdraw = publish({
      exclusive: true,
      items: matches.map(({ control, option }) => ({
        id: `${control.id}:${option.value}`,
        label: option.label,
        detail: assetSubtitle(option),
        preview: <AssetThumb option={option} size="small" />,
        edit: { text: `@${option.value} ` },
      })),
    });
    return withdraw || undefined;
  }, [query, publish, spec, state, draft.media]);
  return null;
}

export const inject = ["conversation"];
export const apply: PluginModule["apply"] = (ctx) => {
  // No thread reply offers "Also send to channel": an agent asked to post in
  // the channel does it.
  ctx.conversation.registerThreadBroadcastPolicy?.({
    id: "never",
    hide: () => true,
    subscribe: () => () => {},
  });
  ctx.conversation.registerTool({
    id: "panel-draft",
    title: "Agent panel",
    component: DraftWatcher,
  });
  ctx.conversation.registerAnnotator({
    id: "panel-handles",
    title: "Agent assets",
    component: TextWatcher,
  });
  ctx.conversation.registerAccessory({
    id: "panel",
    title: "Agent panel",
    component: PanelAccessory,
  });
  ctx.conversation.registerCompletionSupplement({
    id: "panel-assets",
    title: "Assets",
    match(observation, context) {
      const draft = getDraft(draftKey(context.channelId, context.threadRootId));
      if (!draft.active || observation.start !== observation.end) return null;
      const query = handleQueryAtEnd(
        observation.text.slice(0, observation.start),
      );
      if (query === null) return null;
      return {
        start: observation.start - query.length - 1,
        end: observation.end,
        query,
      };
    },
    component: AssetSuggestions,
  });
  ctx.conversation.registerSendGate({
    id: "panel",
    hold(message, session) {
      const key = draftKey(message.channelId, message.threadRootId);
      const draft = getDraft(key);
      const state = activeState(draft);
      const active = draft.active;
      if (
        !active ||
        !state ||
        !message.recipients.includes(active.panel.pubkey)
      )
        return false;
      const spec = active.panel.composer;
      // The composer has handed its files to the send by now, so count what
      // the message carries.
      const of = (type: string) =>
        message.attachments.filter((file) => file.type.startsWith(type));
      const images = of("image/").length;
      const videos = of("video/");
      const lengths = videos.flatMap((video) => {
        const seconds = videoLengths.get(video.url);
        return seconds === undefined ? [] : [seconds];
      });
      const sent =
        state.images === images && state.videos === videos.length
          ? state
          : followAttachments(state, spec, images, videos.length);
      const refuse = sendBlockReason(
        sent,
        spec,
        lengths.length ? Math.min(...lengths) : null,
      );
      if (refuse) return { refuse };
      const tag = composerTag(
        active.panel.harnessId,
        composerPayload(sent, spec),
      );
      saveMemory(message.channelId, active.panel.harnessId, toSavedState(sent));
      // The next mention restores the request just sent, not this draft's picks.
      const states = new Map(draft.states);
      states.delete(active.panel.pubkey);
      updateDraft(key, { states, error: null });
      queueMicrotask(() => {
        publishHeld([tag], message, () =>
          ctx.conversation.publish(session, message),
        ).catch((error: unknown) =>
          updateDraft(key, {
            error: `Unable to send to ${active.name}: ${sentence(error instanceof Error ? error.message : String(error))}`,
          }),
        );
      });
      return true;
    },
  });
};
