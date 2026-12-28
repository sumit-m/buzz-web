/** Reviews in chats: a link to one in a sentence, the card below it, and the
 * message that is only about one, such as that it was opened or merged. */
import { LinkLabel } from "../../src/bundled/links/InlineLink";
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import type { Navigation } from "../../src/features/navigation/controller";
import type { ChannelMessage } from "../../src/features/relay/contracts";
import type { RelayData } from "../../src/features/relay/service";
import {
  ArrowRightIcon,
  GitBranchIcon,
  GitPullRequestIcon,
} from "../../src/shared/design-system/icons/index";
import inline from "../../src/shared/InlineReference.module.css";
import { useRelay, useRelaySession } from "../shared/relay";
import { filesTarget } from "./Browser";
import styles from "./Files.module.css";
import { AuthorAvatar } from "./RepoParts";
import { profileName, useProfiles } from "./RepositoryPage";
import {
  announcedReview,
  type Review,
  type ReviewPlace,
  reviewIn,
  useReview,
} from "./reviews";
import { StateIcon, stateLabel } from "./WorkItems";
import type { RelaySession } from "../../src/features/relay/session";

type Relay = Readonly<{ relay: RelayData }>;

const Tile = () => (
  <span className={styles.reviewTile}>
    <GitPullRequestIcon size={14} aria-hidden="true" />
  </span>
);

const Branch = ({ name }: { name: string }) => (
  <span className={styles.reviewBranch} title={name}>
    <GitBranchIcon size={12} aria-hidden="true" />
    <span className={styles.truncate}>{name}</span>
  </span>
);

function Author({
  pubkey,
  session,
}: {
  pubkey: string;
  session: RelaySession;
}) {
  const profiles = useProfiles(session, [pubkey]);
  const name = profileName(profiles, pubkey);
  return (
    <span className={styles.reviewBy}>
      <AuthorAvatar name={name} picture={profiles.get(pubkey)?.picture} />
      <span className={styles.truncate}>{name}</span>
    </span>
  );
}

const State = ({ review }: { review: Review }) => (
  <span className={styles.reviewFacts}>
    <StateIcon kind="prs" size={14} state={review.state} />
    {stateLabel("prs", review.state)}
  </span>
);

function Card({
  onOpen,
  place,
  session,
  short = false,
  since,
}: {
  onOpen(): void;
  place: ReviewPlace;
  session: RelaySession | undefined;
  /** In the app's slot below a message: two lines. */
  short?: boolean;
  since?: number;
}) {
  const review = useReview(session, place, since);
  return (
    <button
      className={styles.reviewCard}
      data-short={short || undefined}
      data-testid="review-card"
      onClick={onOpen}
      type="button"
    >
      {review && session ? (
        <>
          <span className={styles.reviewTop}>
            <span className={styles.reviewFacts}>
              <Tile />
              <span className={styles.truncate}>{review.repository}</span>
            </span>
            <State review={review} />
          </span>
          <span className={styles.reviewTitle}>{review.title}</span>
          {short ? null : (
            <span className={styles.reviewWay}>
              <Author pubkey={review.author} session={session} />
              {review.source ? <Branch name={review.source} /> : null}
              {review.target ? (
                <span className={styles.reviewInto}>
                  {review.source ? (
                    <ArrowRightIcon size={12} aria-hidden="true" />
                  ) : null}
                  <Branch name={review.target} />
                </span>
              ) : null}
            </span>
          )}
        </>
      ) : (
        <span className={styles.reviewFacts}>
          <Tile />
          {review === null
            ? "This review was deleted, or you can't see it"
            : "Loading review…"}
        </span>
      )}
    </button>
  );
}

export const isAboutReview = ({ content }: ChannelMessage) =>
  announcedReview(content) !== undefined;

export function ReviewMessage({
  message,
  open,
  relay,
}: Relay & { message: ChannelMessage; open: Navigation["open"] }) {
  const { scope, session } = useRelay(relay);
  const place = announcedReview(message.content);
  if (!place) return null;
  const { owner, dtag, id } = place;
  return (
    <Card
      onOpen={() =>
        void open(filesTarget({ owner, dtag, tab: "review", item: id }, scope))
      }
      place={place}
      session={session}
      since={message.createdAt}
    />
  );
}

export function ReviewLinkCard({ open, relay, url }: LinkPreviewProps & Relay) {
  const session = useRelaySession(relay);
  const place = reviewIn(url);
  return place ? (
    <Card short onOpen={() => open()} place={place} session={session} />
  ) : null;
}

export function ReviewLink({ relay, url }: Relay & { url: string }) {
  const review = useReview(
    useRelaySession(relay),
    reviewIn(url) as ReviewPlace,
  );
  return (
    <LinkLabel
      href={url}
      icon={
        <span
          aria-hidden="true"
          className={`${inline.icon} ${styles.linkIcon}`}
        >
          <GitPullRequestIcon />
        </span>
      }
      label={review?.title ?? "Review"}
    />
  );
}
