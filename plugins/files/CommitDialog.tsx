/** A change as one commit, as GitHub asks for it: a message written for you,
 * and either the branch it was made on or a new one with a review. */
import { type ReactNode, useState } from "react";
import { GitBranchIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import {
  Radio,
  RadioGroup,
} from "../../src/shared/design-system/ui/RadioGroup";
import { Textarea } from "../../src/shared/design-system/ui/Textarea";
import styles from "./Files.module.css";
import { branchNameProblem, newBranchFor } from "./refs";
import { DialogTitle } from "./RepoParts";
import { AnnounceChoice, type NewsChannel } from "./Review";

export type CommitChoice = Readonly<{
  subject: string;
  description: string;
  /** A new branch to commit to, with a review; the branch shown otherwise. */
  branch?: string;
  /** Tell the channel about the review. */
  announce?: boolean;
}>;

export function CommitDialog({
  action = "Commit",
  blocked,
  branch,
  children,
  described = true,
  destructive = false,
  error,
  first = false,
  focusMessage = true,
  icon,
  message,
  news,
  onClose,
  onCommit,
  open = true,
  pending,
  ready: complete = true,
  taken,
  title,
}: {
  /** What the button does, in a word. */
  action?: string;
  /** Why it can't go to `branch` itself, when it can't. */
  blocked: string | undefined;
  branch: string;
  /** What changes, above the message. */
  children: ReactNode;
  /** Asks for a description too. */
  described?: boolean;
  /** Removes something: a red button. */
  destructive?: boolean;
  /** Why the last try was refused. */
  error: string | undefined;
  /** The repository's first commit: there is no other branch to offer. */
  first?: boolean;
  /** The message takes the keyboard as it opens. */
  focusMessage?: boolean;
  icon?: ReactNode;
  /** Written for the member, who may change it. */
  message: string;
  /** Where the member can announce a review. */
  news: NewsChannel | undefined;
  onClose(): void;
  onCommit(choice: CommitChoice): void;
  /** Closed, it keeps what was written in it. */
  open?: boolean;
  pending: boolean;
  /** What is to be committed can be. */
  ready?: boolean;
  taken(name: string): boolean;
  title: string;
}) {
  const [edited, setEdited] = useState<string>();
  const subject = edited ?? message;
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<"branch" | "review">("branch");
  const [announce, setAnnounce] = useState(true);
  const [named, setNamed] = useState<string>();
  const name = named ?? newBranchFor(message, taken);
  const review = blocked !== undefined || picked === "review";
  const wanted = name.trim();
  const problem = review ? branchNameProblem(wanted, taken) : undefined;
  const ready =
    complete && subject.trim() !== "" && (!review || (wanted && !problem));
  return (
    <Dialog
      open={open}
      dismissOnOutsideClick
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      size="compact"
      title={icon ? <DialogTitle icon={icon}>{title}</DialogTitle> : title}
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            {...(destructive ? { "data-zerox-confirm": "" } : {})}
            loading={pending}
            disabled={pending || !ready}
            onClick={() =>
              onCommit({
                subject: subject.trim(),
                description: description.trim(),
                ...(review
                  ? { branch: wanted, announce: news !== undefined && announce }
                  : {}),
              })
            }
          >
            {review ? `${action} and open review` : action}
          </Button>
        </>
      }
    >
      <div className={styles.mergeForm}>
        {children}
        <Field label="Message">
          <Input
            autoFocus={focusMessage}
            value={subject}
            disabled={pending}
            onChange={(event) => setEdited(event.target.value)}
          />
        </Field>
        {described ? (
          <Field label="Description" optional>
            <Textarea
              rows={3}
              value={description}
              disabled={pending}
              placeholder="What changed and why"
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        ) : null}
        {first ? null : (
          <Field label="Where to commit" labelVisibility="hidden">
            <RadioGroup
              size="sm"
              value={review ? "review" : "branch"}
              disabled={pending}
              onValueChange={setPicked}
            >
              <Radio
                size="sm"
                value="branch"
                disabled={blocked !== undefined}
                label={
                  <>
                    Commit to{" "}
                    <span className={styles.branch}>
                      <GitBranchIcon size={14} aria-hidden="true" />
                      {branch}
                    </span>
                  </>
                }
                description={blocked}
              />
              <Radio
                size="sm"
                value="review"
                label="Commit to a new branch and open a review"
              />
            </RadioGroup>
          </Field>
        )}
        {review ? (
          <Field label="Branch" error={wanted ? problem : undefined}>
            <Input
              value={name}
              disabled={pending}
              onChange={(event) => setNamed(event.target.value)}
            />
          </Field>
        ) : null}
        {review && news ? (
          <div className={styles.dialogChoices}>
            <AnnounceChoice
              checked={announce}
              disabled={pending}
              news={news}
              onChange={setAnnounce}
              what="review"
            />
          </div>
        ) : null}
        {error ? (
          <p className={`${styles.error} ${styles.commitError}`} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
