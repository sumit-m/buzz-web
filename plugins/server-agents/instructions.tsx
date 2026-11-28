// A server agent's instructions, as 0.X's "Agent instructions": the owner
// edits them here, the server keeps them (buzz-agents' API) and buzz-acp
// gives them to the agent every session. Bestie's switches add and remove
// their sections through the same provider.
import { useEffect, useState } from "react";
import type { Agents, AgentViewProps } from "../../src/features/agents/service";
import { Button } from "../../src/shared/design-system/ui/Button";
import { InlineHeader } from "../../src/shared/design-system/ui/Header";
import { Textarea } from "../../src/shared/design-system/ui/Textarea";

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

export function createInstructionsTab(agents: Agents) {
  return function InstructionsTab({ agent }: AgentViewProps) {
    const hosted = agents.hostedInstructions(agent.pubkey);
    const [base, setBase] = useState<string>();
    const [draft, setDraft] = useState("");
    const [reads, setReads] = useState(0);
    const [state, setState] = useState<{ saving?: boolean; error?: string }>(
      {},
    );
    // biome-ignore lint/correctness/useExhaustiveDependencies: `reads` asks again.
    useEffect(() => {
      if (!hosted) return;
      const controller = new AbortController();
      setBase(undefined);
      hosted.get(controller.signal).then(
        (text) => {
          setBase(text);
          setDraft(text);
          setState({});
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setState({ error: message(error) });
        },
      );
      return () => controller.abort();
    }, [agent.pubkey, reads]);
    if (!hosted)
      return (
        <p className="text-body-sm text-secondary">
          Instructions aren't available for this agent here.
        </p>
      );
    const save = () => {
      if (base === undefined) return;
      setState({ saving: true });
      hosted.set(draft, base, AbortSignal.timeout(60_000)).then(
        () => {
          setBase(draft);
          setState({});
        },
        (error: unknown) => setState({ error: message(error) }),
      );
    };
    const changed = base !== undefined && draft !== base;
    return (
      <div className="grid gap-3">
        <InlineHeader
          title="Instructions"
          level={4}
          subtitle="What the agent follows in every conversation, kept on the server. Saving restarts it if it is running, which ends a turn in progress."
        />
        {base === undefined && !state.error ? (
          <p className="text-body-sm text-secondary">Reading the server…</p>
        ) : (
          <Textarea
            aria-label="Instructions"
            appearance="outlined"
            rows={16}
            value={draft}
            disabled={base === undefined || !!state.saving}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}
        {state.error && (
          <p role="alert" className="m-0 text-body-sm text-danger">
            {state.error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {(changed || state.error) && (
            <Button
              disabled={!!state.saving}
              onClick={() => setReads((count) => count + 1)}
            >
              {changed ? "Discard" : "Read again"}
            </Button>
          )}
          <Button
            variant="prominent"
            disabled={!changed}
            loading={!!state.saving}
            onClick={save}
          >
            Save
          </Button>
        </div>
      </div>
    );
  };
}
