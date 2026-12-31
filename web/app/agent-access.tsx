// LOCAL DIVERGENCE (buzz-web): who can use a server agent, on the Agents page
// and in its profile.
import { Hint } from "../../plugins/shared/Hint";
import { useIdentityNames } from "../../src/features/identity-names/react";
import { useProfiles } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { avatarMedia } from "../../src/shared/avatar-source";
import { LockIcon, UsersIcon } from "../../src/shared/design-system/icons";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import { AvatarStack } from "../../src/shared/design-system/ui/AvatarStack";
import { InlineHeader } from "../../src/shared/design-system/ui/Header";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import { type ListedAgent, useAgentDirectory } from "./agent-directory";
import styles from "./agent-list.module.css";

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
    <>
      <Avatar src={person.src} alt="" fallback={person.name} size="compact" />
      <span>{person.you ? "You" : person.name}</span>
    </>
  );
}

/** Whom it takes instructions from, besides its owner. */
const chosen = (agent: ListedAgent) =>
  agent.respondTo === "allowlist"
    ? agent.allowlist.filter((key) => key !== agent.owner)
    : [];

function OwnerOnly({ owner, ...reader }: Reader & { owner: string }) {
  const [person] = usePeople(reader, [owner]);
  return (
    <>
      <LockIcon size={16} aria-hidden="true" />
      <span>Only {person?.you ? "you" : person?.name}</span>
    </>
  );
}

const Everyone = () => (
  <>
    <UsersIcon size={16} aria-hidden="true" />
    <span>Anyone</span>
  </>
);

function Chosen({ keys, ...reader }: Reader & { keys: readonly string[] }) {
  const people = usePeople(reader, keys);
  return (
    <Hint
      text={people
        .map((person) => (person.you ? "You" : person.name))
        .join(", ")}
    >
      <span className={styles.cell}>
        <AvatarStack items={people.slice(0, 3)} />
        <span>
          {people.length === 1 ? "1 person" : `${people.length} people`}
        </span>
      </span>
    </Hint>
  );
}

export function AgentAccess({
  agent,
  ...reader
}: Reader & { agent: ListedAgent }) {
  const people = chosen(agent);
  if (agent.respondTo === "anyone") return <Everyone />;
  return people.length ? (
    <Chosen keys={people} {...reader} />
  ) : (
    <OwnerOnly owner={agent.owner} {...reader} />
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
        <div className={styles.cell}>
          <AgentAccess agent={agent} {...reader} />
        </div>
      )}
    </section>
  );
}
