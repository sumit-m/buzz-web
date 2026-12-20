/** One commit as the server reads it: `git show --format=fuller`, a header,
 * the indented message, then the patch. */
import { useEffect, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import type { GitSnapshot } from "../../src/features/repos/git";

export type CommitText = {
  author: string;
  /** Unix seconds, when the header's date reads. */
  date: number | undefined;
  subject: string;
  body: string;
  patch: string;
};

const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
const GIT_DATE =
  /^\w{3} (\w{3}) (\d{1,2}) (\d\d):(\d\d):(\d\d) (\d{4}) ([+-])(\d\d)(\d\d)$/;

/** Git's default date, `Fri Dec 18 07:57:02 2026 +0000`, as Unix seconds. */
function gitDate(text: string) {
  const [, month = "", day, hour, minute, second, year, sign, oh, om] =
    GIT_DATE.exec(text.trim()) ?? [];
  const at = MONTHS.indexOf(month);
  if (!year || at < 0 || at % 3) return undefined;
  const utc = Date.UTC(
    Number(year),
    at / 3,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  const offset = (Number(oh) * 60 + Number(om)) * (sign === "-" ? -1 : 1);
  return utc / 1000 - offset * 60;
}

export function parseCommit(text: string): CommitText {
  const lines = text.split("\n");
  const blank = lines.indexOf("");
  const header = blank < 0 ? lines : lines.slice(0, blank);
  const field = (name: string) =>
    header
      .find((line) => line.startsWith(`${name}:`))
      ?.slice(name.length + 1)
      .trim() ?? "";
  const start = lines.findIndex(
    (line, at) => at > blank && line.startsWith("diff --git "),
  );
  const message = (
    blank < 0 ? [] : lines.slice(blank + 1, start < 0 ? undefined : start)
  )
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n")
    .trim();
  const [subject = "", ...rest] = message.split("\n");
  return {
    author: field("Author").replace(/\s*<[^>]*>$/, ""),
    date: gitDate(field("AuthorDate")),
    subject,
    body: rest.join("\n").trim(),
    patch: start < 0 ? "" : lines.slice(start).join("\n"),
  };
}

export type CommitState =
  | { status: "loading" }
  | { status: "ready"; snapshot: GitSnapshot }
  | { status: "error" };

export function useCommit(
  session: RelaySession,
  owner: string,
  dtag: string,
  commit: string | undefined,
): CommitState {
  const [state, setState] = useState<CommitState>({ status: "loading" });
  useEffect(() => {
    if (!commit || !session.projectGit) return;
    const controller = new AbortController();
    setState({ status: "loading" });
    session.projectGit.read({ owner, dtag, commit }, controller.signal).then(
      (snapshot) => setState({ status: "ready", snapshot }),
      () => !controller.signal.aborted && setState({ status: "error" }),
    );
    return () => controller.abort();
  }, [session, owner, dtag, commit]);
  return state;
}
