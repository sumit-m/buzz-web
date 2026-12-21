/**
 * What a member has open in a repository or a Folder, as the tags a message
 * from its chat carries. The first tag marks the message as the chat's and
 * names what it is about (`buzz-repo-chat`, `buzz-folder-chat`); the agent
 * runner gives such a conversation its own session. The others say what is
 * in view: ids and paths only, since names, titles and paths are written by
 * other people.
 */
export const REPO_CHAT_TAG = "buzz-repo-chat";
export const FOLDER_CHAT_TAG = "buzz-folder-chat";

/** What a chat is about and what its next message says is in view. */
export type ChatSubject = Readonly<{
  /** Names the conversation kept for it. */
  id: string;
  tags: readonly (readonly string[])[];
  /** For Preview message context: a label and a value per tag. */
  preview: readonly (readonly [label: string, value: string])[];
}>;

export type RepoView = Readonly<{
  owner: string;
  dtag: string;
  tab: string;
  /** The branch or tag shown, by its full name. */
  ref?: string | undefined;
  path?: string | undefined;
  archive?: string | undefined;
  /** A task's or review's event id. */
  item?: string | undefined;
  commit?: string | undefined;
}>;

export type FolderView = Readonly<{
  folder: string;
  /** The directory or file open inside it, or inside `archive`. */
  path?: string | undefined;
  archive?: string | undefined;
}>;

const MAX_VALUE = 1024;

// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this removes
const CONTROL = /[\u0000-\u001f\u007f]+/g;

/** One line, bounded: a value can't forge another tag or flood the turn. */
const clean = (value: string) =>
  value.replace(CONTROL, " ").trim().slice(0, MAX_VALUE);

type Field = readonly [tag: string, label: string, value: string | undefined];

function subject(
  id: string,
  marker: Field,
  fields: readonly Field[],
): ChatSubject {
  const sent = [marker, ...fields].flatMap(([tag, label, value]) => {
    const cleaned = value ? clean(value) : "";
    return cleaned ? [{ tag, label, value: cleaned }] : [];
  });
  return {
    id,
    tags: sent.map(({ tag, value }) => [tag, value]),
    preview: sent.map(({ label, value }) => [label, value] as const),
  };
}

export const repositoryAddress = (owner: string, dtag: string) =>
  `30617:${owner}:${dtag}`;

export function repositorySubject(view: RepoView): ChatSubject {
  return subject(
    `repo:${view.owner}/${view.dtag}`,
    [REPO_CHAT_TAG, "Repository", repositoryAddress(view.owner, view.dtag)],
    [
      ["buzz-repo-tab", "Tab", view.tab],
      ["buzz-repo-branch", "Branch", view.ref],
      ["buzz-repo-archive", "Archive", view.archive],
      ["buzz-repo-path", "Path", view.path],
      ["buzz-repo-item", "Item", view.item],
      ["buzz-repo-commit", "Commit", view.commit],
    ],
  );
}

export function folderSubject(view: FolderView): ChatSubject {
  return subject(
    `folder:${view.folder}`,
    [FOLDER_CHAT_TAG, "Folder", view.folder],
    [
      ["buzz-folder-archive", "Archive", view.archive],
      ["buzz-folder-path", "Path", view.path],
    ],
  );
}
