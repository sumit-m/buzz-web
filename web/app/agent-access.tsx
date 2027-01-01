// LOCAL DIVERGENCE (buzz-web): who can use a server agent, on the Agents page
// and in its profile.
import { Hint } from "../../plugins/shared/Hint";
import { listCard } from "../../plugins/shared/ListCard";
import { useIdentityNames } from "../../src/features/identity-names/react";
import { useProfiles } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { avatarMedia } from "../../src/shared/avatar-source";
import { LockIcon, UsersIcon } from "../../src/shared/design-system/icons";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import { InlineHeader } from "../../src/shared/design-system/ui/Header";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import { type ListedAgent, useAgentDirectory } from "./agent-directory";
import styles from "./agent-access.module.css";

type Reader = Readonly<{
  session: RelaySession;
  viewer: string | undefined;
}>;

function usePeople({ session, viewer }: Reader, keys: readonly string[]) {
  const profiles = useProfiles(session.profiles, keys);
  const nameOf = useIdentityNames(session.names);
  return keys.map((id) => {
    const profile = profiles.get(id);
    return {
      id,
      you: id === viewer,
      name: nameOf(id, profile?.name ?? formatPublicKey(id) ?? id),
      src: avatarMedia(profile?.picture, session.media),
      shape: "circle" as const,
    };
  });
}

export function AgentOwner({ owner, ...reader }: Reader & { owner: string }) {
  const [person] = usePeople(reader, [owner]);
  if (!person) return null;
  return (
    <span className={styles.owner}>
      <Avatar src={person.src} alt="" fallback={person.name} size="tiny" />
      <span className={listCard.cut}>{person.you ? "You" : person.name}</span>
    </span>
  );
}

/** Whom it takes instructions from, besides its owner. */
const chosen = (agent: ListedAgent) =>
  agent.respondTo === "allowlist"
    ? agent.allowlist.filter((key) => key !== agent.owner)
    : [];

/** Nobody but its owner can use it. */
export const ownerOnly = (agent: ListedAgent) =>
  agent.respondTo !== "anyone" && !chosen(agent).length;

/** Who can use it, in a few words, and in full. */
function useAccess(agent: ListedAgent, reader: Reader) {
  const keys = chosen(agent);
  const people = usePeople(reader, keys.length ? keys : [agent.owner]);
  if (agent.respondTo === "anyone")
    return {
      Icon: UsersIcon,
      label: "Anyone",
      full: "Anyone can use this agent",
    };
  if (keys.length)
    return {
      Icon: UsersIcon,
      label: keys.length === 1 ? "1 person" : `${keys.length} people`,
      full: people
        .map((person) => (person.you ? "You" : person.name))
        .join(", "),
    };
  const owner = people[0]?.you ? "you" : people[0]?.name;
  return {
    Icon: LockIcon,
    label: `Only ${owner}`,
    full: `Only ${owner} can use this agent`,
  };
}

export function AgentAccessChip({
  agent,
  ...reader
}: Reader & { agent: ListedAgent }) {
  const { Icon, label, full } = useAccess(agent, reader);
  return (
    <Hint text={full}>
      <span className={listCard.chip} data-chip="">
        <Icon size={12} aria-hidden="true" />
        <span className={listCard.cut}>{label}</span>
      </span>
    </Hint>
  );
}

function AgentAccess({ agent, ...reader }: Reader & { agent: ListedAgent }) {
  const { Icon, label } = useAccess(agent, reader);
  return (
    <div className={styles.cell}>
      <Icon size={16} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** The agent's entry in the community's list, for its profile. */
export function useListedAgent(pubkey: string, scope: string | undefined) {
  return useAgentDirectory(scope)?.agents?.find(
    (agent) => agent.pubkey === pubkey,
  );
}

function ChosenList({ keys, ...reader }: Reader & { keys: readonly string[] }) {
  return (
    <ul className={styles.people}>
      {usePeople(reader, keys).map((person) => (
        <li key={person.id} className={styles.cell}>
          <Avatar src={person.src} alt="" fallback={person.name} size="small" />
          <span>{person.you ? `${person.name} (you)` : person.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** "Who can use it" in an agent's profile, its people by name. */
export function AgentAccessSection({
  agent,
  ...reader
}: Reader & { agent: ListedAgent }) {
  const people = chosen(agent);
  return (
    <section aria-label="Who can use it" className={styles.section}>
      <InlineHeader title="Who can use it" />
      {people.length ? (
        <ChosenList keys={people} {...reader} />
      ) : (
        <AgentAccess agent={agent} {...reader} />
      )}
    </section>
  );
}
