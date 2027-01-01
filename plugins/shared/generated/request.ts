/** What made a generated image or video, as its agent's panel has it. */
import type { RelaySession } from "../../../src/features/relay/session";
import { usePanels } from "./panels";
import { canRegenerate, type ImageSidecar } from "./sidecar";
import { type AgentPanel, editTargetFor } from "./state";

export type Request = Readonly<{
  panel: AgentPanel;
  /** The agent's name, as the mention reads. */
  name: string;
  sidecar: ImageSidecar;
  prompt: string;
}>;

/** A prompt without the agent mentions it may open with (older sidecars kept
 * them), so a request made again mentions the agent once. */
export function withoutMentions(prompt: string, names: readonly string[]) {
  let text = prompt.trim();
  for (;;) {
    const lower = text.toLowerCase();
    const name = names.find((candidate) => {
      const mention = `@${candidate.toLowerCase()}`;
      return (
        lower.startsWith(mention) &&
        !/[\p{L}\p{N}_.-]/u.test(text[mention.length] ?? "")
      );
    });
    if (!name) return text;
    text = text.slice(name.length + 1).trimStart();
  }
}

/** The agents' names (a mention, never an asset) and the panel that made
 * `sidecar`, with the request Edit and Regenerate make again. */
export function useRequest(
  session: RelaySession,
  sidecar: ImageSidecar,
  author: string | undefined,
) {
  const { panels } = usePanels(session);
  const profiles = session.profiles.snapshot();
  const agents = [...panels.values()].flatMap((panel) => {
    const name = profiles.get(panel.pubkey)?.name;
    return name ? [panel.label, name] : [panel.label];
  });
  const request = ((): Request | null => {
    if (!sidecar.prompt || !canRegenerate(sidecar.origin)) return null;
    const panel = editTargetFor(
      [...panels.values()],
      author ?? null,
      sidecar.values,
    );
    if (!panel) return null;
    const name = profiles.get(panel.pubkey)?.name ?? panel.label;
    return {
      panel,
      name,
      sidecar,
      prompt: withoutMentions(sidecar.prompt, agents),
    };
  })();
  return { panels, agents, request };
}
