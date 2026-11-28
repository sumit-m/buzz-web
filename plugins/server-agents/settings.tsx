// What the owner sets for a server agent in its Runtime tab, as 0.X's agent
// profile offered it: who can send it instructions (with the people chosen),
// how its conversations are scoped, how many turns run at once, and the
// effort its harness offers for its model. The server keeps them over
// agents.toml (buzz-agents `settings.rs`) and restarts the agent to apply
// them.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Agent } from "../../src/features/agents/service";
import { usePeople } from "../../src/features/direct-messages/usePeople";
import type { RelaySession } from "../../src/features/relay/session";
import { avatarMedia } from "../../src/shared/avatar-source";
import { SEARCH_MIN_CHARS } from "../../src/shared/search-debounce";
import {
  ChatCircleIcon,
  CpuIcon,
  SquaresFourIcon,
  UsersIcon,
  WarningCircleIcon,
  XIcon,
} from "../../src/shared/design-system/icons";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import { NavigationItem } from "../../src/shared/design-system/ui/NavigationItem";
import { PreferenceRow } from "../../src/shared/design-system/ui/PreferenceRow";
import { SearchField } from "../../src/shared/design-system/ui/SearchField";
import { Select } from "../../src/shared/design-system/ui/Select";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import { type Runtime, type Settings, writeSettings } from "./client";
import styles from "./runtime.module.css";

const WHO = [
  {
    value: "owner-only",
    label: "Only me (default)",
    description: "Only you and your agents can send instructions.",
  },
  {
    value: "anyone",
    label: "Anyone",
    description:
      "Anyone in a channel the agent belongs to can send instructions.",
  },
  {
    value: "allowlist",
    label: "Selected people",
    description: "You, your agents and the people you choose.",
  },
];

const CONTEXT = [
  {
    value: "channel",
    label: "Entire channel",
    description: "Shares one conversation across every thread in a channel.",
  },
  {
    value: "thread",
    label: "Each thread",
    description: "Gives each thread its own conversation.",
  },
];

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

/** Saves `change` over what the agent runs with now. */
function useSave(agent: Agent, runtime: Runtime, saved: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const save = async (
    change: Partial<Settings> & { effort?: string | null },
  ) => {
    setPending(true);
    setError(undefined);
    try {
      const effort =
        "effort" in change ? change.effort : (runtime.effort ?? null);
      await writeSettings(
        agent.relay,
        agent.pubkey,
        {
          respondTo: change.respondTo ?? runtime.respondTo,
          allowlist: change.allowlist ?? runtime.allowlist,
          sessionPolicy: change.sessionPolicy ?? runtime.sessionPolicy,
          parallel: change.parallel ?? runtime.parallel,
          effort: effort ?? "",
        },
        AbortSignal.timeout(30_000),
      );
      saved();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setPending(false);
    }
  };
  return { pending, error, save };
}

/** The people `allowlist` admits: those chosen, then a directory search. */
function People({
  chosen,
  disabled,
  onChange,
  session,
}: {
  chosen: readonly string[];
  disabled: boolean;
  onChange(keys: string[]): void;
  session: RelaySession;
}) {
  const [query, setQuery] = useState("");
  const directory = usePeople(session, query);
  const profiles = useSyncExternalStore(
    session.profiles.subscribe,
    session.profiles.snapshot,
    session.profiles.snapshot,
  );
  const key = chosen.join(",");
  useEffect(() => {
    if (key) void session.profiles.ensure(key.split(",")).catch(() => {});
  }, [session, key]);
  const picked = new Set(chosen);
  const name = (pubkey: string) => {
    const profile = profiles.get(pubkey);
    return profile && !profile.nameIsFallback
      ? profile.name
      : (formatPublicKey(pubkey) ?? pubkey.slice(0, 8));
  };
  const found = query.trim()
    ? directory.people.filter(
        (person) =>
          !person.isAgent &&
          person.pubkey !== session.viewer &&
          !picked.has(person.pubkey),
      )
    : [];
  return (
    <div className={styles.people}>
      <SearchField
        label="Search people"
        placeholder="Search people"
        value={query}
        disabled={disabled}
        onValueChange={setQuery}
        maxLength={256}
      />
      {chosen.length || found.length ? (
        <ul className={styles.peopleList}>
          {chosen.map((pubkey) => (
            <li key={pubkey}>
              <NavigationItem
                variant="option"
                aria-current={false}
                disabled={disabled}
                icon={
                  <Avatar
                    alt=""
                    fallback={name(pubkey)}
                    src={avatarMedia(
                      profiles.get(pubkey)?.picture,
                      session.media,
                    )}
                    size="small"
                  />
                }
                label={name(pubkey)}
                trailing={
                  <IconButton
                    size="sm"
                    aria-label={`Remove ${name(pubkey)}`}
                    disabled={disabled}
                    icon={<XIcon size={14} aria-hidden="true" />}
                    onClick={() =>
                      onChange(chosen.filter((item) => item !== pubkey))
                    }
                  />
                }
              />
            </li>
          ))}
          {found.map((person) => (
            <li key={person.pubkey}>
              <NavigationItem
                variant="option"
                aria-current={false}
                disabled={disabled}
                onClick={() => {
                  onChange([...chosen, person.pubkey]);
                  setQuery("");
                }}
                icon={
                  <Avatar
                    alt=""
                    fallback={person.name}
                    src={avatarMedia(person.picture, session.media)}
                    size="small"
                  />
                }
                label={person.name}
              />
            </li>
          ))}
        </ul>
      ) : query.trim().length >= SEARCH_MIN_CHARS && !directory.loading ? (
        <p className="text-body-sm text-secondary">No one matches.</p>
      ) : null}
    </div>
  );
}

function Warning({ children }: { children: string }) {
  return (
    <p className={styles.warning} role="note">
      <WarningCircleIcon size={16} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Who can send instructions, conversation context and parallel turns. */
export function AgentSettings({
  agent,
  runtime,
  saved,
  session,
}: {
  agent: Agent;
  runtime: Runtime;
  saved(): void;
  session: RelaySession | undefined;
}) {
  const { pending, error, save } = useSave(agent, runtime, saved);
  const [who, setWho] = useState(runtime.respondTo);
  const [people, setPeople] = useState<readonly string[]>(runtime.allowlist);
  const [parallel, setParallel] = useState(String(runtime.parallel));
  useEffect(() => {
    setWho(runtime.respondTo);
    setPeople(runtime.allowlist);
    setParallel(String(runtime.parallel));
  }, [runtime]);
  const whoOption = WHO.find((option) => option.value === who);
  const peopleChanged =
    people.length !== runtime.allowlist.length ||
    people.some((key, index) => key !== runtime.allowlist[index]);
  const count = Number(parallel);
  const parallelValid = Number.isInteger(count) && count >= 1 && count <= 32;
  const commitParallel = () => {
    if (parallelValid && count !== runtime.parallel)
      void save({ parallel: count });
    else if (!parallelValid) setParallel(String(runtime.parallel));
  };
  return (
    <>
      <PreferenceRow
        icon={<UsersIcon size={20} aria-hidden="true" />}
        title="Who can send instructions"
        subtitle={whoOption?.description ?? who}
        trailing={
          <Select
            label="Who can send instructions"
            variant="compact"
            align="end"
            value={who}
            disabled={pending}
            groups={[{ label: "", options: WHO }]}
            onValueChange={(value) => {
              setWho(value);
              // Choosing people waits for them; the others apply at once.
              if (value !== "allowlist") void save({ respondTo: value });
            }}
          />
        }
      />
      {who === "allowlist" && session ? (
        <div className={styles.whoDetail}>
          <People
            chosen={people}
            disabled={pending}
            onChange={setPeople}
            session={session}
          />
          {runtime.respondTo !== "allowlist" || peopleChanged ? (
            <div className={styles.whoActions}>
              <Button
                size="sm"
                disabled={pending}
                onClick={() => {
                  setWho(runtime.respondTo);
                  setPeople(runtime.allowlist);
                }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="prominent"
                loading={pending}
                disabled={pending || !people.length}
                onClick={() =>
                  void save({ respondTo: "allowlist", allowlist: [...people] })
                }
              >
                Save
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {who === "anyone" ? (
        <Warning>
          Anyone in its channels can use this agent to act on the server as it,
          including its files, accounts and connected tools.
        </Warning>
      ) : null}
      <PreferenceRow
        icon={<ChatCircleIcon size={20} aria-hidden="true" />}
        title="Conversation context"
        subtitle={
          CONTEXT.find((option) => option.value === runtime.sessionPolicy)
            ?.description ?? runtime.sessionPolicy
        }
        trailing={
          <Select
            label="Conversation context"
            variant="compact"
            align="end"
            value={runtime.sessionPolicy}
            disabled={pending}
            groups={[{ label: "", options: CONTEXT }]}
            onValueChange={(sessionPolicy) => void save({ sessionPolicy })}
          />
        }
      />
      <PreferenceRow
        icon={<SquaresFourIcon size={20} aria-hidden="true" />}
        title="Parallel turns"
        subtitle="How many conversations it works on at once, 1–32."
        trailing={
          <span className={styles.parallel}>
            <Input
              aria-label="Parallel turns"
              inputMode="numeric"
              value={parallel}
              disabled={pending}
              onChange={(event) => setParallel(event.target.value)}
              onBlur={commitParallel}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitParallel();
              }}
            />
          </span>
        }
      />
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** The effort the harness offers for its model; Default is its own. */
export function EffortSelect({
  agent,
  runtime,
  saved,
}: {
  agent: Agent;
  runtime: Runtime;
  saved(): void;
}) {
  const { pending, error, save } = useSave(agent, runtime, saved);
  // A harness's own "default" level is what Default already names.
  const levels = runtime.effortLevels
    .filter((level) => level.value !== "default")
    .map((level) => ({
      value: level.value,
      label: level.name ?? level.value,
      ...(level.description ? { description: level.description } : {}),
    }));
  const current = runtime.effort ?? "";
  // A level saved before the harness stopped offering it stays visible.
  if (current && !levels.some((level) => level.value === current))
    levels.push({ value: current, label: current });
  return (
    <>
      <PreferenceRow
        icon={<CpuIcon size={20} aria-hidden="true" />}
        title="Effort"
        subtitle="How hard the model thinks before it answers."
        trailing={
          <Select
            label="Effort"
            variant="compact"
            align="end"
            value={current}
            disabled={pending}
            groups={[
              {
                label: "",
                options: [{ value: "", label: "Default" }, ...levels],
              },
            ]}
            onValueChange={(effort) => void save({ effort })}
          />
        }
      />
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}
