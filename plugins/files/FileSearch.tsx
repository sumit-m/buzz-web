/** Search beside the files: names, then a card for each file with the text in
 * it, its lines opening the file there. */
import { Hint } from "../shared/Hint";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  CaretDownIcon,
  CaretRightIcon,
  FolderSimpleIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { SearchField } from "../../src/shared/design-system/ui/SearchField";
import {
  FileIcon,
  type FileKind,
  fileKind,
  SmallFileIcon,
} from "../shared/FileIcon";
import tints from "../shared/FileIcon.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { Marked, useColoured } from "../shared/documents/CodeLines";
import { blobUrl } from "../shared/file-server/client";
import styles from "./Files.module.css";
import {
  fileName,
  folderOf,
  imageMimeForPath,
  type RepoFile,
  videoMimeForPath,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import {
  type FoundFile,
  type FoundLine,
  markedTerms,
  marksIn,
  type Search,
  searchWords,
} from "./search";
import { useThumbnail } from "./Tiles";

const KINDS: Record<FileKind, string> = {
  document: "Documents",
  code: "Code",
  image: "Pictures",
  video: "Videos",
  audio: "Audio",
  pdf: "PDF",
  table: "Tables",
  archive: "Archives",
  file: "Other",
};

/** Two rows of tiles at the sidebar's own width, or three to have them all. */
const NAMES_FIRST = 4;
const NAMES_ALL = 6;

const folderLabel = (path: string) => folderOf(path).replace(/\/$/, "") || "/";

type Open = (path: string, line?: number) => void;

function NameTile({
  file,
  onOpen,
  repository,
  words,
}: {
  file: RepoFile;
  onOpen: Open;
  repository: Repository;
  words: readonly string[];
}) {
  const name = fileName(file.path);
  const pictured = !!(imageMimeForPath(name) ?? videoMimeForPath(name));
  const { ref, state } = useThumbnail(
    (shown, type) => blobUrl(repository, shown, type),
    { name, path: file.path, type: "file", ...(pictured ? { file } : {}) },
  );
  return (
    <Hint text={file.path}>
      <button
        className={styles.iconTile}
        onClick={() => onOpen(file.path)}
        ref={ref}
        type="button"
      >
        <span
          className={`${styles.iconTileIcon} ${tints.tinted}`}
          data-kind={fileKind(name)}
        >
          {state ? (
            <img alt="" className={styles.foundPicture} src={state.src} />
          ) : (
            <FileIcon kind={fileKind(name)} />
          )}
        </span>
        <span className={styles.iconTileText}>
          <span className={`${styles.iconTileName} ${styles.truncate}`}>
            <Marked marks={marksIn(name, words)} runs={[{ content: name }]} />
          </span>
          <span className={`${styles.iconTileDetail} ${styles.truncate}`}>
            {folderLabel(file.path)}
          </span>
        </span>
      </button>
    </Hint>
  );
}

/** The lines without the indentation they all have. */
function dedented(lines: readonly FoundLine[]) {
  const indents = lines
    .filter(({ text }) => text.trim())
    .map(({ text }) => text.length - text.trimStart().length);
  const shared = Math.min(...indents, Number.POSITIVE_INFINITY);
  return shared && Number.isFinite(shared)
    ? lines.map((line) => ({ ...line, text: line.text.slice(shared) }))
    : lines;
}

function CardLines({
  current,
  disabled,
  lines: found,
  onOpen,
  path,
  query,
}: {
  /** The line of this file on screen. */
  current: number | undefined;
  disabled: boolean;
  lines: readonly FoundLine[];
  onOpen: Open;
  path: string;
  query: string;
}) {
  const lines = useMemo(() => dedented(found), [found]);
  const terms = useMemo(() => markedTerms(query, lines), [query, lines]);
  const runs = useColoured(fileName(path), lines);
  return (
    <div className={styles.foundLines}>
      {lines.map(({ at, hit, text }, index) => (
        <button
          aria-current={at === current || undefined}
          className={styles.foundLine}
          data-hit={hit}
          // Lines are missing between this one and the last.
          data-apart={
            (index > 0 && lines[index - 1]?.at !== at - 1) || undefined
          }
          disabled={disabled}
          key={at}
          onClick={() => onOpen(path, at)}
          type="button"
        >
          <span className={styles.foundNumber}>{at}</span>
          <span className={styles.foundText}>
            <Marked
              marks={hit ? marksIn(text, terms) : []}
              runs={runs[index] ?? [{ content: text }]}
            />
          </span>
        </button>
      ))}
    </div>
  );
}

function Card({
  current,
  editing,
  file: { count, path },
  onOpen,
  search,
}: {
  current: number | undefined;
  /** The file is in the editor, which nothing here takes away. */
  editing: boolean;
  file: FoundFile;
  onOpen: Open;
  search: Search;
}) {
  const lines = search.lines[path];
  const folded = search.folded.has(path);
  const left = count - (lines ?? []).filter(({ hit }) => hit).length;
  const name = fileName(path);
  return (
    <li className={styles.foundCard}>
      <div className={styles.foundHead}>
        <button
          aria-expanded={!folded}
          aria-label={`Matches in ${name}`}
          className={styles.foundFold}
          onClick={() => search.fold(path)}
          type="button"
        >
          {folded ? (
            <CaretRightIcon size={14} aria-hidden="true" />
          ) : (
            <CaretDownIcon size={14} aria-hidden="true" />
          )}
        </button>
        <Hint text={path}>
          <button
            className={styles.foundName}
            disabled={editing}
            onClick={() => onOpen(path)}
            type="button"
          >
            <SmallFileIcon name={name} />
            <span className={`${styles.foundLabel} ${styles.truncate}`}>
              {name}
            </span>
            <span className={`${styles.foundFolder} ${styles.truncate}`}>
              {folderLabel(path)}
            </span>
          </button>
        </Hint>
        <span className={styles.foundCount}>
          {count.toLocaleString()} {count === 1 ? "match" : "matches"}
        </span>
      </div>
      {folded ? null : !lines ? (
        <p className={styles.foundNote} role="status">
          <LoadingSpinner />
          Loading…
        </p>
      ) : (
        <>
          {lines.length ? (
            <CardLines
              current={current}
              disabled={editing}
              lines={lines}
              onOpen={onOpen}
              path={path}
              query={search.query}
            />
          ) : null}
          {left > 0 ? (
            search.opened.has(path) || !lines.length ? (
              <p className={styles.foundNote}>
                {lines.length
                  ? `${left.toLocaleString()} more ${left === 1 ? "match" : "matches"} in this file.`
                  : "The file is too large to show its matches here."}
              </p>
            ) : (
              <button
                className={styles.foundMore}
                onClick={() => search.open(path)}
                type="button"
              >
                <CaretDownIcon size={14} aria-hidden="true" />
                Show {left.toLocaleString()} more{" "}
                {left === 1 ? "match" : "matches"}
              </button>
            )
          ) : null}
        </>
      )}
    </li>
  );
}

function Heading({ children, count }: { children: ReactNode; count: string }) {
  return (
    <h3 className={styles.foundHeading}>
      {children} <span>{count}</span>
    </h3>
  );
}

export function FileSearch({
  editing,
  line,
  onClose,
  onOpen,
  repository,
  search,
}: {
  /** The path of the file in the editor. */
  editing: string | undefined;
  /** The line a result opened, still on screen. */
  line: Readonly<{ path: string; line: number }> | undefined;
  onClose(): void;
  onOpen: Open;
  repository: Repository;
  search: Search;
}) {
  const { folder, kinds, names, shown, status, text, texts, wanted } = search;
  const field = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it opens
  useEffect(() => {
    if (!(field.current instanceof HTMLInputElement)) return;
    // Back at results on a phone, the keyboard would cover them.
    if (text && window.matchMedia("(hover: none)").matches) return;
    field.current.focus();
    field.current.select();
  }, []);
  const words = useMemo(() => searchWords(text), [text]);
  // Of the names searched for now, which change with every letter.
  const [everyName, setEveryName] = useState("");
  const listed =
    everyName === text || names.length <= NAMES_ALL
      ? names
      : names.slice(0, NAMES_FIRST);
  const more = search.more ? "+" : "";
  const none = wanted && !status && !names.length && !texts.length;
  return (
    <aside aria-label="Search files" className={styles.history}>
      <header className={styles.historyHead}>
        <h2 className={styles.historyTitle}>Search</h2>
        {status === "searching" ? <LoadingSpinner /> : null}
        <span className={styles.historyClose}>
          <IconButton
            aria-label="Close search"
            icon={<XIcon size={16} aria-hidden="true" />}
            onClick={onClose}
            size="sm"
            title="Close"
            variant="ghost"
          />
        </span>
      </header>
      <div className={styles.foundBar}>
        <SearchField
          inputRef={field}
          label="Search files"
          onValueChange={search.setText}
          placeholder="Search names and text"
          value={text}
          variant="compact"
        />
        {search.folders.length ? (
          <MenuRoot>
            <MenuTrigger
              render={
                <Button size="sm" variant="outline-subtle">
                  <FolderSimpleIcon size={14} aria-hidden="true" />
                  <span className={styles.foundFolderPick}>
                    {folder ? folder.slice(0, -1) : "All folders"}
                  </span>
                  <CaretDownIcon size={12} aria-hidden="true" />
                </Button>
              }
            />
            <MenuPopup align="end">
              <MenuRadioGroup
                onValueChange={(value: string) => search.setFolder(value)}
                value={folder}
              >
                <MenuRadioItem closeOnClick value="">
                  All folders
                </MenuRadioItem>
                {search.folders.map((path) => (
                  <MenuRadioItem closeOnClick key={path} value={path}>
                    {path.slice(0, -1)}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </MenuRoot>
        ) : null}
      </div>
      <div className={styles.foundBody} aria-busy={status === "searching"}>
        {!wanted ? (
          <p className={styles.foundHint}>
            Find files by their name, or by the text inside them.
          </p>
        ) : null}
        {status === "failed" ? (
          <div className={styles.foundHint} role="alert">
            Unable to search the files.
            <Button size="sm" onClick={search.retry}>
              Retry
            </Button>
          </div>
        ) : null}
        {none ? (
          <div className={styles.foundNone} role="status">
            <span aria-hidden="true">
              <MagnifyingGlassIcon size={20} />
            </span>
            <strong>
              Nothing found for “{text.trim()}”
              {folder ? ` in ${folder.slice(0, -1)}` : ""}
            </strong>
            {folder ? (
              <Button size="sm" onClick={() => search.setFolder("")}>
                Search all folders
              </Button>
            ) : (
              <p>Check the spelling, or search for part of the word.</p>
            )}
          </div>
        ) : null}
        {kinds.size > 1 ? (
          <fieldset aria-label="Kind of file" className={styles.foundKinds}>
            <button
              aria-pressed={!search.kind}
              onClick={() => search.setKind(undefined)}
              type="button"
            >
              All{" "}
              <span>
                {search.files.toLocaleString()}
                {more}
              </span>
            </button>
            {(Object.keys(KINDS) as FileKind[]).map((kind) =>
              kinds.has(kind) ? (
                <button
                  aria-pressed={search.kind === kind}
                  key={kind}
                  onClick={() =>
                    search.setKind(search.kind === kind ? undefined : kind)
                  }
                  type="button"
                >
                  {KINDS[kind]} <span>{kinds.get(kind)?.toLocaleString()}</span>
                </button>
              ) : null,
            )}
          </fieldset>
        ) : null}
        {names.length ? (
          <section>
            <Heading count={names.length.toLocaleString()}>File names</Heading>
            <div className={styles.foundNames}>
              {listed.map((file) => (
                <NameTile
                  file={file}
                  key={file.path}
                  onOpen={onOpen}
                  repository={repository}
                  words={words}
                />
              ))}
            </div>
            {listed.length < names.length ? (
              <button
                className={styles.foundAll}
                onClick={() => setEveryName(text)}
                type="button"
              >
                Show all {names.length.toLocaleString()} names
              </button>
            ) : null}
          </section>
        ) : null}
        {texts.length ? (
          <section>
            <Heading count={`${texts.length.toLocaleString()}${more}`}>
              Text in files
            </Heading>
            <ul className={styles.foundCards}>
              {shown.map((file) => (
                <Card
                  current={line?.path === file.path ? line.line : undefined}
                  editing={editing === file.path}
                  file={file}
                  key={file.path}
                  onOpen={onOpen}
                  search={search}
                />
              ))}
            </ul>
            {shown.length < texts.length ? (
              <div className={styles.olderCommits}>
                <Button
                  size="sm"
                  variant="outline-subtle"
                  onClick={search.showMore}
                >
                  Show more files
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </aside>
  );
}
