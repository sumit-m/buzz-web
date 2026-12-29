/**
 * A server agent's timers (Bestie's check-ins: Hourly notes, Nightly review)
 * as relay workflows the owner owns, in the owner's DM with the agent. The
 * relay runs them whether or not Buzz is open: each run posts "@agent <wake>"
 * and the check-in's steps, which wakes the agent as the owner's request.
 * Bestie's switches save them through the agents service's hosted
 * `attention` (a LOCAL DIVERGENCE); a workflow's description keeps the
 * Interest and timer it was made from, so reading them back is exact.
 */
import {
  type AttentionValue,
  interestSlug,
  type Interest,
  type TimerWatch,
  watchSlug,
} from "../../src/features/agents/attention";
import type { Agents } from "../../src/features/agents/service";
import { directMessageWith } from "../../src/features/direct-messages/message-person";
import type { RelayData } from "../../src/features/relay/service";
import type {
  WorkflowCapability,
  WorkflowDefinition,
} from "../../src/features/workflows/types";
import { relayOrigin } from "../../src/features/communities/destination";

const NAME = "Check-in: ";
const MARK = "buzz-web check-in";
const OPERATION_MS = 30_000;

type Stored = Readonly<{
  mark: typeof MARK;
  interest: Interest;
  timer: TimerWatch;
}>;

function stored(definition: WorkflowDefinition): Stored | undefined {
  try {
    const parsed = JSON.parse(definition.yaml) as {
      description?: unknown;
    };
    if (typeof parsed.description !== "string") return undefined;
    const value = JSON.parse(parsed.description) as Stored;
    return value.mark === MARK ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The schedule: daily ones at the hour they were armed for (UTC cron),
 * others every `interval_secs`. */
function trigger(timer: TimerWatch) {
  if (timer.interval_secs === 86_400) {
    const at = new Date(timer.armed_at * 1000);
    return {
      on: "schedule",
      cron: `0 ${at.getUTCMinutes()} ${at.getUTCHours()} * * *`,
    };
  }
  return { on: "schedule", interval: `${timer.interval_secs}s` };
}

/** JSON is YAML; the relay stores the text as sent. */
function definitionText(
  id: string,
  agentName: string,
  interest: Interest,
  timer: TimerWatch,
) {
  return JSON.stringify(
    {
      name: `${NAME}${id}`,
      description: JSON.stringify({ mark: MARK, interest, timer }),
      enabled: timer.enabled,
      trigger: trigger(timer),
      steps: [
        {
          id: "wake",
          action: "send_message",
          text: `@${agentName} ${timer.prompt}\n\n${interest.instructions}`,
        },
      ],
    },
    null,
    2,
  );
}

function ready<T>(
  view: ReturnType<WorkflowCapability["definitions"]>,
  read: (data: ReturnType<typeof view.snapshot>["data"]) => T,
  signal: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const { status, data, error } = view.snapshot();
      if (status === "ready") done(() => resolve(read(data)));
      else if (status === "error" || status === "unavailable")
        done(() =>
          reject(new Error(error ?? "Unable to load workflows here.")),
        );
    };
    const stop = view.subscribe(check);
    const abort = () => done(() => reject(signal.reason));
    const done = (finish: () => void) => {
      stop();
      signal.removeEventListener("abort", abort);
      view.dispose();
      finish();
    };
    signal.addEventListener("abort", abort, { once: true });
    void view.refresh();
    check();
  });
}

/** Resolves once the relay accepted the save or delete `eventId` sent. */
function settled(workflows: WorkflowCapability, eventId: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        done(() =>
          reject(new Error("Unable to get an answer from the relay.")),
        ),
      OPERATION_MS,
    );
    const check = () => {
      const operation = workflows.operations
        .snapshot()
        .find((item) => item.eventId === eventId);
      if (!operation || operation.outcome === "pending") return;
      done(() =>
        operation.outcome === "succeeded"
          ? resolve()
          : reject(
              new Error(operation.error ?? "The relay refused the check-in."),
            ),
      );
    };
    const stop = workflows.operations.subscribe(check);
    const done = (finish: () => void) => {
      clearTimeout(timer);
      stop();
      finish();
    };
    check();
  });
}

export function createCheckIns(relay: RelayData, agents: Agents) {
  /** The selected community's session, when it is the agent's. */
  const session = (community: string) => {
    const snapshot = relay.snapshot();
    if (
      snapshot.status !== "ready" ||
      !snapshot.origin ||
      snapshot.origin !== relayOrigin(community)
    )
      throw new Error("Open the agent's community to change its check-ins");
    return snapshot.session;
  };
  /** The owner's check-in workflows in their DM with the agent, by id. */
  async function current(
    community: string,
    pubkey: string,
    signal: AbortSignal,
  ) {
    const live = session(community);
    const dm = directMessageWith(live.channels.list().channels, pubkey)?.id;
    if (!dm) return { dm: undefined, found: new Map() };
    const viewer = relay.snapshot().viewer;
    const found = await ready(
      live.workflows.definitions(dm),
      (data) =>
        new Map(
          data.items.flatMap((definition) => {
            const value =
              definition.owner === viewer ? stored(definition) : undefined;
            return value
              ? [[value.timer.interest_id, { definition, value }]]
              : [];
          }),
        ),
      signal,
    );
    return { dm, found };
  }
  return {
    async read({
      pubkey,
      community,
      signal,
    }: {
      pubkey: string;
      community: string;
      signal: AbortSignal;
    }) {
      const { found } = await current(community, pubkey, signal);
      const attention: Record<string, AttentionValue> = {};
      for (const [id, { value }] of found) {
        attention[interestSlug(id)] = value.interest;
        attention[watchSlug(id)] = value.timer;
      }
      return attention;
    },
    async save({
      pubkey,
      community,
      change,
      signal,
    }: {
      pubkey: string;
      community: string;
      change: Readonly<Record<string, AttentionValue | null>>;
      signal: AbortSignal;
    }) {
      const live = session(community);
      const { found } = await current(community, pubkey, signal);
      const name =
        agents.snapshot().agents.find((agent) => agent.pubkey === pubkey)
          ?.name ?? "agent";
      const ids = new Set(
        Object.keys(change).map((slug) => slug.replace(/^[a-z]+\//, "")),
      );
      for (const id of ids) {
        const interest = change[interestSlug(id)];
        const timer = change[watchSlug(id)];
        const existing = found.get(id)?.definition;
        if (interest === null || timer === null) {
          if (existing)
            await settled(live.workflows, live.workflows.delete(existing));
          continue;
        }
        const nextInterest = interest ?? found.get(id)?.value.interest;
        const nextTimer = timer ?? found.get(id)?.value.timer;
        if (nextInterest?.type !== "interest" || nextTimer?.type !== "timer")
          throw new Error("Server agents only support timed check-ins");
        if (!nextTimer.channel)
          throw new Error(
            "Start a direct message with the agent first. Check-ins arrive there.",
          );
        await settled(
          live.workflows,
          live.workflows.save({
            channelId: nextTimer.channel,
            yaml: definitionText(id, name, nextInterest, nextTimer),
            ...(existing && existing.channelId === nextTimer.channel
              ? { existing }
              : {}),
          }),
        );
        if (existing && existing.channelId !== nextTimer.channel)
          await settled(live.workflows, live.workflows.delete(existing));
      }
    },
  };
}
