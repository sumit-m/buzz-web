/**
 * What the plugin knows about each open composer, keyed by its conversation.
 * The host hands each contribution only part of the draft, so the pieces
 * meet here: the toolbar tool reports recipients, commands and attachments,
 * the annotator the text, and the accessory the agent's panel and its state.
 */
import { useCallback, useSyncExternalStore } from "react";
import type { ComposerToolProps } from "../../../src/features/conversation/contracts";
import type { UploadedAttachment } from "../../../src/features/relay/attachments";
import type { AgentPanel, ComposerPanelState } from "./state";

export type Recipient = Readonly<{ pubkey: string; name: string }>;
export type DraftImage = Readonly<{ id: string; thumb: string }>;
export type DraftMedia = Readonly<{
  images: readonly DraftImage[];
  videos: number;
  /** The shortest attached video's length in seconds, when known. */
  shortestVideo: number | null;
}>;
export type Commands = Pick<
  ComposerToolProps,
  "insertText" | "insertMention" | "focus"
> & {
  /** Attaches files already on the relay, as if uploaded here. */
  attach(files: readonly UploadedAttachment[]): void;
  /** Empties the text and its mentions (the web host's `clearText`). */
  clearText(): boolean;
  /** Replaces a range of the text, leaving the rest as it was (the web
   * host's `replaceText`). */
  replaceText(start: number, end: number, text: string): boolean;
  /** Removes every attached file. */
  detach(): void;
};

export type Draft = Readonly<{
  recipients: readonly Recipient[];
  commands?: Commands | undefined;
  text: string;
  /** The text's runs of ordinary prose, outside chips and line breaks. */
  prose: readonly Readonly<{ start: number; end: number }>[];
  media: DraftMedia;
  /** The addressed agent's panel, and the name the draft mentions it by. */
  active?: Readonly<{ panel: AgentPanel; name: string }> | undefined;
  /** Panel state by agent pubkey; kept while the composer is open. */
  states: ReadonlyMap<string, ComposerPanelState>;
  error: string | null;
}>;

export const NO_MEDIA: DraftMedia = {
  images: [],
  videos: 0,
  shortestVideo: null,
};
const EMPTY: Draft = {
  recipients: [],
  text: "",
  prose: [],
  media: NO_MEDIA,
  states: new Map(),
  error: null,
};

const drafts = new Map<string, Draft>();
const listeners = new Map<string, Set<() => void>>();
/** Unsent panel picks of closed composers, back when the conversation's
 * composer opens again (a channel switch closes it). In memory only; a send
 * already drops the picks it used. */
const keptStates = new Map<string, Draft["states"]>();

export const draftKey = (channelId: string, threadRootId?: string) =>
  `${channelId}|${threadRootId ?? ""}`;

export function getDraft(key: string): Draft {
  return drafts.get(key) ?? EMPTY;
}

export function updateDraft(
  key: string,
  change: Partial<Draft> | ((draft: Draft) => Partial<Draft>),
) {
  const current = getDraft(key);
  const patch = typeof change === "function" ? change(current) : change;
  if (
    Object.entries(patch).every(
      ([name, value]) => current[name as keyof Draft] === value,
    )
  )
    return;
  drafts.set(key, { ...current, ...patch });
  for (const listener of listeners.get(key) ?? []) listener();
}

/** The active panel's state, if the draft addresses an agent with one. */
export function activeState(draft: Draft): ComposerPanelState | undefined {
  return draft.active && draft.states.get(draft.active.panel.pubkey);
}

export function setActiveState(key: string, state: ComposerPanelState) {
  updateDraft(key, (draft) => {
    if (!draft.active) return {};
    const states = new Map(draft.states);
    states.set(draft.active.panel.pubkey, state);
    return { states, error: null };
  });
}

function subscribe(key: string, listener: () => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
    const kept = keptStates.get(key);
    keptStates.delete(key);
    if (kept && !drafts.has(key)) drafts.set(key, { ...EMPTY, states: kept });
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size) return;
    listeners.delete(key);
    // A closed composer leaves behind its saved request and unsent picks.
    const states = drafts.get(key)?.states;
    if (states?.size) keptStates.set(key, states);
    drafts.delete(key);
  };
}

export function useDraft(key: string): Draft {
  const listen = useCallback(
    (listener: () => void) => subscribe(key, listener),
    [key],
  );
  return useSyncExternalStore(
    listen,
    () => getDraft(key),
    () => EMPTY,
  );
}
