/** The Teams tab, and a team's form in the page, laid out as 0.X's Create
 * team dialog. How a team is saved is upstream's (AgentsPage.tsx at
 * c6a701d2af); it has no instructions or versions here, as a team is only a
 * convenience for adding several agents to a channel. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  splitChecked,
  useCheckedAtOpen,
} from "../../../src/features/search/checked-first";
import styles from "../../../src/bundled/agents/AgentsPage.module.css";
import cardStyles from "../../../src/bundled/agents/AgentCard.module.css";
import { AgentPortrait, TeamCard } from "../../../src/bundled/agents/AgentCard";
import type { Agent, Agents, Team } from "../../../src/features/agents/service";
import type { RelaySession } from "../../../src/features/relay/session";
import { AlertDialog } from "../../../src/shared/design-system/ui/AlertDialog";
import { Button } from "../../../src/shared/design-system/ui/Button";
import { Checkbox } from "../../../src/shared/design-system/ui/Checkbox";
import { TeamRobotsIcon } from "../team-robots-icon";
import { Field } from "../../../src/shared/design-system/ui/Field";
import { Input } from "../../../src/shared/design-system/ui/Input";
import { Textarea } from "../../../src/shared/design-system/ui/Textarea";
import { publicKeyLabels } from "../../../src/shared/identity/public-key";
import {
  SideHeader,
  TeamSyncLine,
  UnlistedName,
} from "../../../src/bundled/agents/AgentsPage";
import form from "./team-form.module.css";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function Teams({
  agents,
  session,
  saved,
  teams,
  editing,
  removing,
  onEdit,
  onDone,
  onRemove,
  onSaved,
  onBusy,
  newTeam,
}: {
  agents: Agents;
  session: RelaySession | undefined;
  saved: readonly Agent[];
  teams: readonly Team[];
  /** A team's id while it is edited, or "new" for one being made. */
  editing: string | undefined;
  /** A team while its delete runs, which may have left `teams`. */
  removing: Team | undefined;
  onEdit(id: string): void;
  /** Closes the editor, asking about its unsaved edits first. */
  onDone(): void;
  onRemove(team: Team): Promise<void>;
  onSaved(id: string): void;
  onBusy(busy: boolean, dirty: boolean): void;
  newTeam: ReactNode;
}) {
  const team =
    teams.find((item) => item.id === editing) ??
    (removing?.id === editing ? removing : undefined);
  if (editing === "new" || team)
    return (
      <TeamEditor
        key={editing}
        agents={agents}
        session={session}
        saved={saved}
        {...(team ? { team } : {})}
        onRemove={onRemove}
        onBusy={onBusy}
        onSaved={onSaved}
        onDone={onDone}
      />
    );
  const byKey = new Map(saved.map((agent) => [agent.pubkey, agent]));
  return (
    <div className="grid gap-4">
      <div className={cardStyles.grid}>
        {newTeam}
        {teams.length > 0 && (
          <ul className="contents" aria-label="Teams">
            {teams.map((item) => (
              <li key={item.id} className="contents">
                <TeamCard
                  name={item.name}
                  aria-label={item.name}
                  members={item.members.flatMap((pubkey) => {
                    const member = byKey.get(pubkey);
                    return member
                      ? [{ ...member, community: member.relay || undefined }]
                      : [];
                  })}
                  onClick={() => onEdit(item.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const sameMembers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((pubkey) => b.includes(pubkey));

function TeamEditor({
  agents,
  session,
  saved,
  team,
  onRemove,
  onBusy,
  onSaved,
  onDone,
}: {
  agents: Agents;
  session: RelaySession | undefined;
  saved: readonly Agent[];
  team?: Team;
  /** Deletes the team, keeping this editor open until that ends. */
  onRemove(team: Team): Promise<void>;
  /**
   * Whether edits are unsaved or a Save runs, and whether edits are unsaved
   * with no Save running, which closing asks about.
   */
  onBusy(busy: boolean, dirty: boolean): void;
  /** Ends the saved team's visits, even once this editor is gone. */
  onSaved(id: string): void;
  onDone(): void;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [instructions, setInstructions] = useState(team?.instructions ?? "");
  const [members, setMembers] = useState<readonly string[]>(
    team?.members ?? [],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const askDelete = (open: boolean) => {
    setError("");
    setDeleting(open);
  };
  const done = useRef(onDone);
  done.current = onDone;
  // A Save that finishes after this editor is gone leaves whatever editor
  // replaced it alone; its team's visits still end through `onSaved`.
  useEffect(
    () => () => {
      done.current = () => {};
    },
    [],
  );
  // What a synced Save revises, and a new team's id for every retry.
  const [opened] = useState(team);
  const nameEdited = !!opened && name !== opened.name;
  const membersEdited = !!opened && !sameMembers(members, opened.members);
  const edited = opened
    ? nameEdited || membersEdited || instructions !== opened.instructions
    : !!(name.trim() || instructions || members.length);
  const busy = pending || edited;
  // A Save closes this editor itself once done, so nothing is asked then.
  const dirty = edited && !pending;
  useEffect(() => {
    onBusy(busy, dirty);
    return () => onBusy(false, false);
  }, [busy, dirty, onBusy]);
  const [draft] = useState(() => crypto.randomUUID());
  const which = opened ? { id: opened.id } : { draft };
  // While it has unsaved changes or a Save running, a local team isn't moved
  // to its community, which would close this editor.
  const held =
    !!opened &&
    (pending ||
      name !== opened.name ||
      instructions !== opened.instructions ||
      members.length !== opened.members.length ||
      members.some((pubkey) => !opened.members.includes(pubkey)));
  useEffect(
    () => (held && opened ? agents.holdTeam(opened.id) : undefined),
    [agents, held, opened],
  );
  // Each hosted agent picked, as listed then in the only community with it.
  const [picked, setPicked] = useState<ReadonlyMap<string, Agent>>(
    () => new Map(),
  );
  // Only a team Save puts in this community can have its hosted agents.
  const listed = agents.teamHere(which)
    ? saved
    : saved.filter((agent) => agent.place === "here");
  // Hosted agents picked where Save puts the team stay choices while not
  // listed, as while its agent list is read again or once one is deleted, so
  // each can be unchecked. Not one picked in another community, as before
  // selecting this one, which can't have it.
  const choices = [
    ...listed,
    ...[...picked.values()].filter(
      (agent) =>
        agents.teamHere(which, agent.relay) &&
        !listed.some((item) => item.pubkey === agent.pubkey),
    ),
  ];
  // Members the team has here that aren't choices, as an agent deleted, taken
  // out of this community or on another device: listed so each can be
  // unchecked.
  const unlisted =
    opened && agents.teamHere(which)
      ? opened.members.filter(
          (pubkey) => !choices.some((agent) => agent.pubkey === pubkey),
        )
      : [];
  const labels = publicKeyLabels(unlisted);
  // Until this community's agent records are read, hosted agents and ones on
  // other devices aren't listed, so none is said to be missing.
  const { agents: known, agentsRead } = agents.snapshot();
  const rows = [
    ...choices.map((agent) => ({
      pubkey: agent.pubkey,
      name: agent.name,
      agent,
      note: undefined,
    })),
    ...unlisted.map((pubkey) => {
      const agent = known.find((item) => item.pubkey === pubkey);
      return {
        pubkey,
        agent: undefined,
        name:
          agent?.name ??
          (session ? (
            <UnlistedName session={session} pubkey={pubkey} />
          ) : (
            labels.get(pubkey)
          )),
        note: agent || !agentsRead ? undefined : "Not in your agents list",
      };
    }),
  ];
  // Members when the editor opened list first; checking one moves no row.
  const membersAtOpen = new Set(
    useCheckedAtOpen(members, String(opened?.revision ?? "")),
  );
  const ordered = splitChecked(
    rows,
    membersAtOpen,
    (agent) => agent.pubkey,
  ).flat();
  // What Save gets: members among these choices, ones the team already has,
  // and agents here in other communities.
  const kept = members.filter(
    (pubkey) =>
      choices.some((agent) => agent.pubkey === pubkey) ||
      opened?.members.includes(pubkey) ||
      agents.memberships(pubkey).length > 0,
  );
  // Members not in this community, which it doesn't list but keeps.
  const away = members.filter(
    (pubkey) =>
      !rows.some((row) => row.pubkey === pubkey) &&
      agents.memberships(pubkey).length > 0,
  ).length;
  const act = async (work: () => Promise<unknown>) => {
    if (pending) return;
    setPending(true);
    setError("");
    const ended = onSaved;
    const id = opened?.id;
    try {
      await work();
      if (id) ended(id);
      // The latest, as Back may have moved on while it ran.
      done.current();
    } catch (reason) {
      setError(message(reason));
      setPending(false);
    }
  };
  const save = () =>
    act(() =>
      agents.saveTeam({
        ...(opened ? { id: opened.id, opened } : { draft }),
        name: name.trim(),
        instructions,
        members: kept,
      }),
    );
  return (
    <form
      className={`${styles.sideBody} ${form.teamForm}`}
      aria-label={team ? `Edit ${team.name}` : "New team"}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        // Not while Save runs, as its button keeps focus while loading, nor
        // under the dialog: before focus moves into it, its Escape starts here.
        // Shift+Escape is Mark all as read's, bound on the window.
        if (event.key !== "Escape" || event.shiftKey || pending || deleting)
          return;
        // The Discard changes prompt this may open adds its Escape listener
        // to the document while this event is still bubbling, and would
        // close on the very key that opened it; the key stops here.
        event.stopPropagation();
        onDone();
      }}
    >
      <div className={form.teamHead}>
        <SideHeader
          title={
            <h3 className="m-0 flex items-center gap-2 text-heading">
              <TeamRobotsIcon size={20} className="shrink-0 text-secondary" />
              {team ? "Edit team" : "Create team"}
            </h3>
          }
          onClose={onDone}
        />
        <p className="m-0 text-body-sm text-secondary">
          Group agents together for quick deployment to channels.
        </p>
      </div>
      {team && <TeamSyncLine agents={agents} id={team.id} />}
      <Field label="Name">
        <Input
          autoFocus
          placeholder="Engineering Squad"
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      {/* As 0.X's teams have; kept in the team's instructions field, and no
          agent is given it. */}
      <Field label="Description">
        <Textarea
          rows={3}
          placeholder="Optional description for this team."
          value={instructions}
          disabled={pending}
          onChange={(event) => setInstructions(event.target.value)}
        />
      </Field>
      <section className={form.teamAgents} aria-label="Agents">
        <h4 className="m-0 buzz-field-label">Agents</h4>
        <p className="m-0 text-caption text-secondary">
          Select the agents to include in this team.
        </p>
        {rows.length ? (
          <div className={form.teamAgentList}>
            {ordered.map(({ pubkey, name, note, agent }) => (
              <Checkbox
                key={pubkey}
                label={
                  <span className={form.teamAgent}>
                    <span className={form.teamAgentAvatar} aria-hidden>
                      {agent && (
                        <AgentPortrait
                          agent={agent}
                          community={agent.relay || undefined}
                        />
                      )}
                    </span>
                    {name}
                  </span>
                }
                description={note}
                checked={members.includes(pubkey)}
                disabled={pending}
                onCheckedChange={(checked) => {
                  if (agent?.place === "hosted")
                    setPicked((last) => new Map(last).set(pubkey, agent));
                  setMembers((last) =>
                    checked
                      ? [...last, pubkey]
                      : last.filter((member) => member !== pubkey),
                  );
                }}
              />
            ))}
          </div>
        ) : (
          <p className="m-0 text-body-sm text-secondary">No agents yet.</p>
        )}
        {away > 0 && (
          <p className="m-0 text-body-sm text-secondary">
            {`+${away} in your other communities, who stay on the team.`}
          </p>
        )}
      </section>
      {error && !deleting && (
        <p role="alert" className="m-0 text-body-sm text-danger">
          {error}
        </p>
      )}
      <div className={form.teamFoot}>
        {team && (
          <Button
            ref={deleteButton}
            variant="destructive"
            disabled={pending}
            onClick={() => askDelete(true)}
          >
            Delete team
          </Button>
        )}
        <span className="flex-1" />
        <Button disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={pending}
          disabled={!name.trim()}
        >
          {team ? "Save" : "Create team"}
        </Button>
      </div>
      {team && deleting && (
        <AlertDialog
          title={`Delete ${team.name}?`}
          description={`${team.revision ? "It's deleted on all your devices. " : ""}Its agents aren't deleted. It can't be undone.`}
          pending={pending}
          // While pending, it closes only with the editor, once the delete
          // ends. The editor also goes if the team is deleted elsewhere, and
          // React has by then cleared Delete team's ref. Either way focus
          // moves to the tab now shown, as leaveListing does.
          finalFocus={() =>
            pending || !deleteButton.current
              ? (document.getElementById("agents-teams-tab") ?? false)
              : deleteButton.current
          }
          onClose={() => askDelete(false)}
          actions={
            <>
              <Button disabled={pending} onClick={() => askDelete(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                loading={pending}
                onClick={() => void act(() => onRemove(team))}
              >
                Delete team
              </Button>
            </>
          }
        >
          {error && (
            <p role="alert" className="m-0 text-body-sm text-danger">
              {error}
            </p>
          )}
        </AlertDialog>
      )}
    </form>
  );
}
