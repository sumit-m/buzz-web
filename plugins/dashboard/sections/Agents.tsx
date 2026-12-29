import { Hint } from "../../shared/Hint";
import { RobotIcon } from "../../../src/shared/design-system/icons";
import type { AgentRow, Usage } from "../client";
import { costOf, usePrices } from "../cost";
import {
  changePercent,
  formatBytes,
  formatCount,
  formatDuration,
  formatTokens,
  formatUsd,
} from "../format";
import styles from "../Dashboard.module.css";
import { Change, Empty, Section, Tile, Tiles } from "./parts";

const STATES: Record<string, string> = {
  running: "Running",
  waiting: "Waiting",
  starting: "Starting",
  stopping: "Stopping",
  failed: "Failed",
  stopped: "Stopped",
};

/** Harnesses that make images and videos rather than spend tokens. */
const MEDIA = new Set(["mage", "imagine", "gpt-image"]);

/** The state's dot: online, away (between states), danger or offline. */
const tone = (state: string) =>
  state === "running"
    ? "online"
    : state === "failed"
      ? "danger"
      : state === "stopped"
        ? "offline"
        : "away";

/** Input and output; cache reads and writes are counted apart. */
const tokensOf = (usage: Usage | undefined) =>
  usage ? usage.input + usage.output : 0;

const total = (
  agents: readonly AgentRow[],
  value: (agent: AgentRow) => number,
) => agents.reduce((sum, agent) => sum + value(agent), 0);

const plural = (count: number, one: string) =>
  `${formatCount(count)} ${one}${count === 1 ? "" : "s"}`;

function Usage30({ agent }: { agent: AgentRow }) {
  const usage = agent.usage;
  if (MEDIA.has(agent.harness))
    return (
      <>
        {plural(usage?.images ?? 0, "image")}
        <span className={`${styles.line} ${styles.muted} text-caption`}>
          {plural(usage?.videos ?? 0, "video")}
        </span>
      </>
    );
  if (!usage || tokensOf(usage) + usage.cacheRead + usage.cacheWrite === 0)
    return <span className={styles.muted}>—</span>;
  return (
    <>
      {formatTokens(tokensOf(usage))}
      <span className={`${styles.line} ${styles.muted} text-caption`}>
        in {formatTokens(usage.input)} · out {formatTokens(usage.output)} ·
        cache {formatTokens(usage.cacheRead + usage.cacheWrite)}
      </span>
    </>
  );
}

function CostCell({ agent }: { agent: AgentRow }) {
  const cost = costOf(agent.usage);
  if (cost.usd === 0 && cost.partial)
    return <span className={styles.muted}>Unknown</span>;
  if (!cost.known) return <span className={styles.muted}>—</span>;
  return (
    <Hint
      text={
        cost.partial
          ? "Some tokens have no known price, so the real cost is higher"
          : undefined
      }
    >
      <span>
        {cost.partial ? "≥ " : ""}
        {formatUsd(cost.usd)}
      </span>
    </Hint>
  );
}

function UsageTiles({
  agents,
  prices,
}: {
  agents: readonly AgentRow[];
  /** Whether list prices have loaded; before, nothing counts as partial. */
  prices: boolean;
}) {
  const now = (value: (usage: Usage) => number) =>
    total(agents, (a) => (a.usage ? value(a.usage) : 0));
  const before = (value: (usage: Usage) => number) =>
    total(agents, (a) => (a.usageBefore ? value(a.usageBefore) : 0));
  const usd = (pick: (a: AgentRow) => Usage | undefined) =>
    total(agents, (a) => costOf(pick(a)).usd);
  const byAgent = (value: (usage: Usage) => number) =>
    agents
      .filter((a) => a.usage && value(a.usage) > 0)
      .map((a) => `${a.name} ${formatCount(value(a.usage as Usage))}`)
      .join(" · ") || undefined;
  const tokens = now((u) => u.input + u.output);
  const cost = usd((a) => a.usage);
  const partial = prices && agents.some((a) => costOf(a.usage).partial);
  const images = (u: Usage) => u.images;
  const videos = (u: Usage) => u.videos;
  return (
    <Tiles>
      <Tile
        label="Tokens, 30 days"
        value={formatTokens(tokens)}
        large
        detail={
          <Change
            neutral
            percent={changePercent(
              tokens,
              before((u) => u.input + u.output),
            )}
          />
        }
      />
      <Tile
        label="Est. cost, 30 days"
        value={
          <Hint
            text={
              partial
                ? "Some tokens have no known price, so the real cost is higher"
                : undefined
            }
          >
            <span>
              {partial ? "≥ " : ""}
              {formatUsd(cost)}
            </span>
          </Hint>
        }
        large
        detail={
          <Change
            neutral
            percent={changePercent(
              cost,
              usd((a) => a.usageBefore),
            )}
          />
        }
      />
      <Tile
        label="Images, 30 days"
        value={formatCount(now(images))}
        large
        detail={byAgent(images)}
      />
      <Tile
        label="Videos, 30 days"
        value={formatCount(now(videos))}
        large
        detail={byAgent(videos)}
      />
    </Tiles>
  );
}

export function AgentsSection({
  agents,
  at,
  openAgent,
}: {
  agents: readonly AgentRow[];
  at: number;
  openAgent(pubkey: string): void;
}) {
  // Re-renders once list prices load, so estimates join reported costs.
  const prices = usePrices();
  const tokens = total(agents, (a) => tokensOf(a.usage));
  const images = total(agents, (a) => a.usage?.images ?? 0);
  const videos = total(agents, (a) => a.usage?.videos ?? 0);
  const cost = agents.map((a) => costOf(a.usage));
  return (
    <Section title="Agents" icon={<RobotIcon size={16} />}>
      {agents.length ? (
        <>
          <UsageTiles agents={agents} prices={prices} />
          <div className={styles.tableWrap}>
            <table className={`${styles.table} text-body-sm`}>
              <thead className="text-caption">
                <tr>
                  <th>Agent</th>
                  <th>State</th>
                  <th>Uptime</th>
                  <th data-numeric>Restarts</th>
                  <th data-numeric>Memory</th>
                  <th data-numeric>Turns</th>
                  <th data-numeric>Failed</th>
                  <th data-numeric>Tokens or media, 30 days</th>
                  <th data-numeric>Est. cost</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((agent) => {
                  const pubkey = agent.pubkey;
                  return (
                    <tr
                      key={agent.name}
                      data-link={pubkey ? "" : undefined}
                      onClick={pubkey ? () => openAgent(pubkey) : undefined}
                    >
                      <td>
                        {pubkey ? (
                          <Hint text={`Open ${agent.name}'s runtime`}>
                            <button
                              type="button"
                              className={styles.rowLink}
                              onClick={(event) => {
                                event.stopPropagation();
                                openAgent(pubkey);
                              }}
                            >
                              {agent.name}
                            </button>
                          </Hint>
                        ) : (
                          agent.name
                        )}
                        <span
                          className={`${styles.line} ${styles.muted} text-caption`}
                        >
                          {agent.harness}
                        </span>
                      </td>
                      <td>
                        <span className={styles.state}>
                          <span
                            className={styles.stateDot}
                            data-tone={tone(agent.state)}
                            aria-hidden
                          />
                          {STATES[agent.state] ?? agent.state}
                        </span>
                      </td>
                      <td>
                        {agent.state === "running" && agent.since !== null
                          ? formatDuration(at - agent.since)
                          : "—"}
                      </td>
                      <td
                        data-numeric
                        data-tone={agent.restarts ? "warning" : undefined}
                      >
                        {formatCount(agent.restarts)}
                      </td>
                      <td data-numeric>
                        {agent.memory === null
                          ? "—"
                          : formatBytes(agent.memory)}
                      </td>
                      <td data-numeric>{formatCount(agent.turns)}</td>
                      <td
                        data-numeric
                        data-tone={agent.failed ? "danger" : undefined}
                      >
                        {formatCount(agent.failed)}
                      </td>
                      <td data-numeric>
                        <Usage30 agent={agent} />
                      </td>
                      <td data-numeric>
                        <CostCell agent={agent} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td colSpan={4} />
                  <td data-numeric>
                    {formatCount(total(agents, (a) => a.turns))}
                  </td>
                  <td data-numeric>
                    {formatCount(total(agents, (a) => a.failed))}
                  </td>
                  <td data-numeric>
                    {[
                      formatTokens(tokens),
                      `${formatCount(images)} img`,
                      `${formatCount(videos)} vid`,
                    ].join(" · ")}
                  </td>
                  <td data-numeric>
                    {prices && cost.some((c) => c.partial) ? "≥ " : ""}
                    {formatUsd(cost.reduce((sum, c) => sum + c.usd, 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
            <p className={`${styles.muted} text-caption`}>
              Estimated from API prices. Agents on a subscription are not billed
              per token.
            </p>
          </div>
        </>
      ) : (
        <Empty>No agents run on this server.</Empty>
      )}
    </Section>
  );
}
