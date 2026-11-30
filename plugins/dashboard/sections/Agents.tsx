import { RobotIcon } from "../../../src/shared/design-system/icons";
import type { AgentRow } from "../client";
import { formatBytes, formatCount, formatDuration } from "../format";
import styles from "../Dashboard.module.css";
import { Empty, Section } from "./parts";

const STATES: Record<string, string> = {
  running: "Running",
  waiting: "Waiting",
  starting: "Starting",
  stopping: "Stopping",
  failed: "Failed",
  stopped: "Stopped",
};

/** The state's dot: online, away (between states), danger or offline. */
const tone = (state: string) =>
  state === "running"
    ? "online"
    : state === "failed"
      ? "danger"
      : state === "stopped"
        ? "offline"
        : "away";

export function AgentsSection({
  agents,
  at,
  openAgent,
}: {
  agents: readonly AgentRow[];
  at: number;
  openAgent(pubkey: string): void;
}) {
  return (
    <Section title="Agents" icon={<RobotIcon size={16} />}>
      {agents.length ? (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} text-body-sm`}>
            <thead className="text-caption">
              <tr>
                <th>Agent</th>
                <th>State</th>
                <th>Uptime</th>
                <th data-numeric>Restarts</th>
                <th data-numeric>Memory</th>
                <th data-numeric>Turns, 30 days</th>
                <th data-numeric>Failed</th>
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
                        <button
                          type="button"
                          className={styles.rowLink}
                          title={`Open ${agent.name}'s runtime`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openAgent(pubkey);
                          }}
                        >
                          {agent.name}
                        </button>
                      ) : (
                        agent.name
                      )}
                      <span className={`${styles.muted} text-caption`}>
                        {" "}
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
                      {agent.memory === null ? "—" : formatBytes(agent.memory)}
                    </td>
                    <td data-numeric>{formatCount(agent.turns)}</td>
                    <td
                      data-numeric
                      data-tone={agent.failed ? "danger" : undefined}
                    >
                      {formatCount(agent.failed)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No agents run on this server.</Empty>
      )}
    </Section>
  );
}
