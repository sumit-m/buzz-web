/** One commit by the member, from the commit dialog's choice to where it shows:
 * the branch on screen, read again, or a new branch with its review open. */
import { useEffect, useRef, useState } from "react";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { commitFiles, type FileChange } from "../shared/file-server/client";
import type { CommitChoice } from "./CommitDialog";
import { cloneUrl, openReview } from "./manage";
import { branchRef } from "./refs";
import type { Repository } from "../shared/file-server/relocate";
import type { NewsChannel } from "./Review";
import { readComparison } from "./review";

/** What a member who can push commits as, and where. */
export type Committing = Readonly<{
  /** The commit on screen; null for a repository with none. */
  at: string | null;
  /** Their name, on the commit. */
  author: string;
  /** The branch shown. */
  branch: string;
  /** Why they can't commit to it themselves, when they can't. */
  blocked: string | undefined;
  /** Where they can announce a review. */
  news: NewsChannel | undefined;
  /** Tells that channel about review `id`. */
  announce(id: string, title: string): void;
  /** Whether a branch has this name. */
  taken(name: string): boolean;
  onBranch(name: string): void;
  onReview(id: string): void;
}>;

/** How long a commit may take to show in the listing before it is taken as
 * shown. */
const SHOWN_MS = 8_000;

export function useCommit({
  committing: { announce, author, branch, onBranch, onReview },
  onCommitted,
  reload,
  repository,
  shown,
}: {
  committing: Committing;
  /** The commit is on the branch shown, and its listing has it. */
  onCommitted(): void;
  /** Reads the branch again. */
  reload(): void;
  repository: Repository;
  /** The listing has the changes. */
  shown: boolean;
}) {
  /** On its way to the server, then on the branch shown until the listing has
   * it, or on a branch of its own until its review opens. */
  const [step, setStep] = useState<"sending" | "here" | "elsewhere">();
  const [error, setError] = useState<string>();
  /** The server found a file changed since the member saw it. */
  const [changed, setChanged] = useState(false);
  const notify = useToastNotification();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `notify` and `onCommitted` are new on every render
  useEffect(() => {
    if (step !== "here") return;
    const done = () => {
      setStep(undefined);
      notify(`Committed to ${branch}.`, "success");
      onCommitted();
    };
    if (shown) return done();
    const timer = setTimeout(done, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [step, shown, branch]);

  /** False when it was refused: `error` or `changed` says why, or nothing when
   * the member cancelled it. */
  const send = async (
    choice: CommitChoice,
    made: {
      at: string | null;
      job?: string;
    } & ({ changes: readonly FileChange[] } | { undo: string }),
  ): Promise<boolean> => {
    const { subject, description } = choice;
    setStep("sending");
    setError(undefined);
    setChanged(false);
    let landed: Awaited<ReturnType<typeof commitFiles>>;
    try {
      landed = await commitFiles(repository, {
        ...made,
        author,
        message: [subject, description].filter(Boolean).join("\n\n"),
        ...(choice.branch
          ? { branch: choice.branch }
          : { ref: branchRef(branch) }),
      });
    } catch (failure) {
      const why = failure as Error & { changed?: boolean; cancelled?: boolean };
      setStep(undefined);
      if (why.changed) {
        setChanged(true);
        reload();
      } else if (!why.cancelled) setError(why.message);
      return false;
    }
    if (!choice.branch) {
      if (!mounted.current) notify(`Committed to ${branch}.`, "success");
      setStep("here");
      reload();
      return true;
    }
    setStep("elsewhere");
    try {
      const { base } = await readComparison(
        repository,
        landed.commit,
        undefined,
        AbortSignal.timeout(60_000),
      );
      const review = await openReview(repository, {
        title: subject,
        body: description,
        commit: landed.commit,
        branch: landed.branch,
        base,
        clone: cloneUrl(repository),
      });
      if (choice.announce) announce(review, subject);
      if (mounted.current) onReview(review);
      else
        notify(
          `Committed to ${landed.branch}, and opened its review.`,
          "success",
        );
    } catch {
      notify(
        `Committed to ${landed.branch}, but unable to open the review.`,
        "error",
      );
      if (mounted.current) onBranch(landed.branch);
    }
    setStep(undefined);
    return true;
  };
  return {
    changed,
    error,
    /** Made, though the page may not show it yet. */
    made: step === "here" || step === "elsewhere",
    pending: step !== undefined,
    send,
  };
}
