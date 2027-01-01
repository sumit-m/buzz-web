/** Links in chats to a repository, a commit, a task, a review, a Folder or a
 * folder: the name in a sentence, the card below it, and the message that is
 * only about one, such as that a review was opened or merged. One file's card
 * is `LinkedFile.tsx`'s. */
import { CutHint, Hint } from "../shared/Hint";
import { type ReactNode, useEffect } from "react";
import { LinkLabel } from "../../src/bundled/links/InlineLink";
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import type { Navigation } from "../../src/features/navigation/controller";
import type { ChannelMessage } from "../../src/features/relay/contracts";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import {
  ArrowRightIcon,
  ChatCircleIcon,
  CheckSquareIcon,
  FolderSimpleIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitPullRequestIcon,
  HashIcon,
  LockIcon,
} from "../../src/shared/design-system/icons/index";
import inline from "../../src/shared/InlineReference.module.css";
import { FolderGitIcon } from "../shared/icons";
import { useRelay, useRelaySession } from "../shared/relay";
import { filesTarget } from "./Browser";
import { linkedIn, linkedItem, linkRoute } from "./FilesLink";
import styles from "./Files.module.css";
import {
  type Facts,
  type Linked,
  type LinkedKind,
  useLinked,
  useRepositoryName,
} from "./linked";
import { useChannelChip } from "./manage";
import { timeAgo } from "../shared/time-ago";
import { AuthorAvatar } from "./RepoParts";
import { authorKey, profileName, useProfiles } from "../shared/profiles";
import { onlyLink, type State } from "./reviews";
import { EntryIcon } from "./Tiles";
import { StateIcon, stateLabel } from "./WorkItems";

type Relay = Readonly<{ relay: RelayData }>;

const KINDS: Record<
  LinkedKind,
  Readonly<{
    Icon: (props: { size?: number }) => ReactNode;
    name: string;
  }>
> = {
  review: {
    Icon: GitPullRequestIcon,
    name: "review",
  },
  task: {
    Icon: CheckSquareIcon,
    name: "task",
  },
  commit: {
    Icon: GitCommitIcon,
    name: "commit",
  },
  repository: {
    Icon: FolderGitIcon,
    name: "repository",
  },
  folder: {
    Icon: FolderSimpleIcon,
    name: "Folder",
  },
  directory: {
    Icon: FolderSimpleIcon,
    name: "folder",
  },
};

function Tile({ kind }: { kind: LinkedKind }) {
  const { Icon } = KINDS[kind];
  return (
    <span aria-hidden="true" className={styles.linkTile} data-kind={kind}>
      <Icon size={14} />
    </span>
  );
}

const Chip = ({
  children,
  icon,
  title,
}: {
  children: string;
  icon?: ReactNode;
  title?: string;
}) => {
  const chip = (
    <span className={styles.linkChip}>
      {icon}
      <span className={styles.truncate}>{children}</span>
    </span>
  );
  return title ? (
    <Hint text={title}>{chip}</Hint>
  ) : (
    <CutHint text={children}>{chip}</CutHint>
  );
};

const Branch = ({ name }: { name: string }) => (
  <Chip icon={<GitBranchIcon size={12} aria-hidden="true" />}>{name}</Chip>
);

const Note = ({ children }: { children: ReactNode }) => (
  <span className={styles.linkNote}>{children}</span>
);

const Person = ({
  name,
  picture,
}: {
  name: string;
  picture: string | undefined;
}) => (
  <span className={styles.linkBy}>
    <AuthorAvatar name={name} picture={picture} />
    <span className={styles.truncate}>{name}</span>
  </span>
);

type InSession = Readonly<{ session: RelaySession }>;

function Author({ pubkey, session }: InSession & { pubkey: string }) {
  const profiles = useProfiles(session, [pubkey]);
  return (
    <Person
      name={profileName(profiles, pubkey)}
      picture={profiles.get(pubkey)?.picture}
    />
  );
}

/** Git has a name only: its picture is a loaded profile's of that name. */
function Committer({ name, session }: InSession & { name: string }) {
  const profiles = useProfiles(session, []);
  const pubkey = authorKey(profiles, name);
  return (
    <Person
      name={name}
      picture={pubkey ? profiles.get(pubkey)?.picture : undefined}
    />
  );
}

function Channel({ id, session }: InSession & { id: string | null }) {
  const { locked, name } = useChannelChip(session)(id);
  const Icon = locked ? LockIcon : HashIcon;
  return (
    <Chip
      icon={<Icon size={12} aria-hidden="true" />}
      title={locked ? "Private channel" : "Channel"}
    >
      {name}
    </Chip>
  );
}

const RepositoryName = ({
  session,
  ...repository
}: InSession & { owner: string; dtag: string }) =>
  useRepositoryName(session, repository);

const ItemState = ({
  kind,
  state,
}: {
  kind: "issues" | "prs";
  state: State;
}) => (
  <>
    <StateIcon kind={kind} size={14} state={state} />
    {stateLabel(kind, state)}
  </>
);

const itemCount = (count: number, more = false) =>
  count
    ? `${count.toLocaleString()}${more ? "+" : ""} ${count === 1 && !more ? "item" : "items"}`
    : "Empty";

const changedAgo = (at: number | undefined) =>
  at === undefined ? undefined : `changed ${timeAgo(at)}`;

function Where({ linked, session }: InSession & { linked: Linked }) {
  if (linked.kind === "repository") return "Repository";
  if (linked.kind === "folder") return "Folder";
  if ("folder" in linked) return linked.folder;
  return (
    <RepositoryName dtag={linked.dtag} owner={linked.owner} session={session} />
  );
}

/** The fact wanted most, at the card's top right. */
function Foremost({
  facts,
  linked,
  session,
}: InSession & { facts: Facts; linked: Linked }) {
  switch (facts.kind) {
    case "review":
      return <ItemState kind="prs" state={facts.state} />;
    case "task":
      return <ItemState kind="issues" state={facts.state} />;
    case "commit":
      return linked.kind === "commit" ? (
        <Hint text={linked.commit}>
          <span className={`${styles.linkChip} ${styles.linkHash}`}>
            {linked.commit.slice(0, 7)}
          </span>
        </Hint>
      ) : null;
    case "directory":
      return itemCount(facts.items);
    default:
      return <Channel id={facts.channelId} session={session} />;
  }
}

/** The full card's last line. */
function Line({ facts, session }: InSession & { facts: Facts }) {
  switch (facts.kind) {
    case "review":
      return (
        <>
          <Author pubkey={facts.author} session={session} />
          {facts.source ? <Branch name={facts.source} /> : null}
          {facts.target ? (
            <span className={styles.linkInto}>
              {facts.source ? (
                <ArrowRightIcon size={12} aria-hidden="true" />
              ) : null}
              <Branch name={facts.target} />
            </span>
          ) : null}
        </>
      );
    case "task":
      return (
        <>
          <Author pubkey={facts.author} session={session} />
          <Note>· {timeAgo(facts.at)}</Note>
          {facts.comments ? (
            <Note>
              ·{" "}
              <Hint text={facts.comments === 1 ? "Comment" : "Comments"}>
                <span className={styles.linkCount}>
                  <ChatCircleIcon size={14} aria-hidden="true" />
                  {facts.comments}
                </span>
              </Hint>
            </Note>
          ) : null}
        </>
      );
    case "commit":
      return (
        <>
          <Committer name={facts.author} session={session} />
          <Note>· {timeAgo(facts.at)}</Note>
          {facts.lines && facts.lines.added + facts.lines.removed ? (
            <Note>
              · <span className={styles.linesAdded}>+{facts.lines.added}</span>{" "}
              <span className={styles.linesRemoved}>
                −{facts.lines.removed}
              </span>
            </Note>
          ) : null}
        </>
      );
    case "repository":
      return facts.branch ? (
        <>
          <Branch name={facts.branch} />
          <Note>{changedAgo(facts.changed)}</Note>
        </>
      ) : (
        <Note>No commits yet</Note>
      );
    case "folder":
      return (
        <Note>
          {[
            facts.items && itemCount(facts.items.count, facts.items.more),
            changedAgo(facts.changed),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Note>
      );
    case "directory":
      return <Note>{changedAgo(facts.changed)}</Note>;
  }
}

function LinkCard({
  instead = null,
  linked,
  onOpen,
  report,
  session,
  short = false,
  since,
}: {
  /** Shown when what is linked is gone, or out of the viewer's reach. */
  instead?: ReactNode;
  linked: Linked;
  onOpen(): void;
  report?: LinkPreviewProps["report"];
  session: RelaySession | undefined;
  /** In the app's slot below a message: two lines. */
  short?: boolean;
  since?: number;
}) {
  const answer = useLinked(session, linked, since);
  const { status } = answer;
  useEffect(() => {
    report?.(
      status === "gone" ? "empty" : status === "loading" ? status : "found",
    );
  }, [report, status]);
  if (status === "gone") return instead;
  const { name } = KINDS[linked.kind];
  return (
    <button
      className={styles.linkCard}
      data-kind={linked.kind}
      data-short={short || undefined}
      data-testid="link-card"
      onClick={onOpen}
      type="button"
    >
      {answer.status === "ready" && session ? (
        <>
          <span className={styles.linkTop}>
            <span className={styles.linkFacts}>
              <Tile kind={linked.kind} />
              <span className={styles.truncate}>
                <Where linked={linked} session={session} />
              </span>
            </span>
            <span className={styles.linkFacts}>
              <Foremost
                facts={answer.facts}
                linked={linked}
                session={session}
              />
            </span>
          </span>
          <span className={styles.linkTitle}>{answer.facts.title}</span>
          {short ? null : (
            <span className={styles.linkLine}>
              <Line facts={answer.facts} session={session} />
            </span>
          )}
        </>
      ) : (
        <span className={styles.linkFacts}>
          <Tile kind={linked.kind} />
          {status === "failed"
            ? `Unable to load this ${name}`
            : `Loading ${name}…`}
        </span>
      )}
    </button>
  );
}

const aboutLink = (content: string) => {
  const url = onlyLink(content);
  const route = url === undefined ? null : linkRoute(url);
  const linked = route && linkedIn(route);
  return url && linked ? { linked, route, url } : undefined;
};

export const isAboutLink = ({ content }: ChannelMessage) =>
  aboutLink(content) !== undefined;

export function LinkMessage({
  message: { content, createdAt },
  open,
  relay,
}: Relay & { message: ChannelMessage; open: Navigation["open"] }) {
  const { scope, session } = useRelay(relay);
  const about = aboutLink(content);
  if (!about) return null;
  const { linked, route, url } = about;
  const onOpen = () => void open(filesTarget(route, scope));
  return (
    <LinkCard
      instead={
        <p className={styles.linkAlone}>
          {content.trim().slice(0, -url.length)}
          <a
            className={inline.link}
            data-link-renderer=""
            href={url}
            onClick={(event) => {
              event.preventDefault();
              onOpen();
            }}
          >
            <FilesLink relay={relay} url={url} />
          </a>
        </p>
      }
      linked={linked}
      onOpen={onOpen}
      session={session}
      since={createdAt}
    />
  );
}

export const hasLinkCard = (url: string) => {
  const route = linkRoute(url);
  return route !== null && linkedIn(route) !== undefined;
};

export function LinkPreviewCard({
  open,
  relay,
  report,
  url,
}: LinkPreviewProps & Relay) {
  const session = useRelaySession(relay);
  const route = linkRoute(url);
  const linked = route && linkedIn(route);
  return linked ? (
    <LinkCard
      linked={linked}
      onOpen={() => open()}
      report={report}
      session={session}
      short
    />
  ) : null;
}

const NamedLink = ({
  icon,
  name,
  url,
}: {
  icon: ReactNode;
  name: string;
  url: string;
}) => (
  <LinkLabel
    href={url}
    icon={
      <span aria-hidden="true" className={`${inline.icon} ${styles.linkIcon}`}>
        {icon}
      </span>
    }
    label={name}
  />
);

function TitledLink({
  linked,
  relay,
  url,
}: Relay & { linked: Linked; url: string }) {
  const answer = useLinked(useRelaySession(relay), linked);
  const { Icon, name } = KINDS[linked.kind];
  const unnamed =
    linked.kind === "commit"
      ? `Commit ${linked.commit.slice(0, 7)}`
      : `${name[0]?.toUpperCase()}${name.slice(1)}`;
  return (
    <NamedLink
      icon={<Icon />}
      name={answer.status === "ready" ? answer.facts.title : unnamed}
      url={url}
    />
  );
}

export function FilesLink({ relay, url }: Relay & { url: string }) {
  const route = linkRoute(url);
  if (!route) return <LinkLabel href={url} />;
  const linked = linkedIn(route);
  if (linked && linked.kind !== "folder" && linked.kind !== "directory")
    return <TitledLink linked={linked} relay={relay} url={url} />;
  const { name, type } = linkedItem(route);
  return (
    <NamedLink
      icon={
        type === "repository" ? (
          <FolderGitIcon />
        ) : (
          <EntryIcon entry={{ name, path: name, type }} />
        )
      }
      name={name}
      url={url}
    />
  );
}
