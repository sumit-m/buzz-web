/**
 * Archives in Files: the formats the file server opens (its own, plus what
 * its bsdtar reads), and an archive's entries as a file list the browser
 * views like a folder's. Everything is read on the server
 * (server/files/archives.ts); nothing is unpacked here.
 */
import { useEffect, useState } from "react";
import { inCommunity } from "../../web/app/community";
import { failureText, type RepoFile } from "../shared/file-server/paths";
import type { FileCommits, FileDates } from "../shared/file-server/client";

export type ArchiveEntry = Readonly<{
  path: string;
  type: "file" | "dir";
  size: number;
  /** Seconds since 1970. */
  modified: number;
  encrypted?: true;
}>;

const asked = new Map<string, Promise<readonly string[]>>();

function askFormats(url: string) {
  let formats = asked.get(url);
  if (!formats) {
    formats = fetch(url)
      .then((response) => (response.ok ? response.json() : {}))
      .then(
        (body: { archives?: unknown }) =>
          Array.isArray(body.archives)
            ? body.archives.filter(
                (ext): ext is string => typeof ext === "string",
              )
            : [],
        () => [],
      );
    asked.set(url, formats);
    // A server that didn't answer is asked again next time.
    void formats.then((list) => !list.length && asked.delete(url));
  }
  return formats;
}

/** The archive extensions the community's file server opens. */
export function useArchiveFormats(): readonly string[] {
  const url = inCommunity("/api/web/repo/capabilities");
  const [formats, setFormats] = useState<readonly string[]>([]);
  useEffect(() => {
    let live = true;
    void askFormats(url).then((list) => live && setFormats(list));
    return () => {
      live = false;
    };
  }, [url]);
  return formats;
}

/** The archive extension `name` ends in, if the server opens it. */
export function archiveExtension(name: string, formats: readonly string[]) {
  const lower = name.toLowerCase();
  return [...formats]
    .sort((a, b) => b.length - a.length)
    .find((ext) => lower.endsWith(`.${ext}`));
}

/** `Guiscape-main` for `Guiscape-main.zip`: the folder it unpacks into. */
export function archiveStem(name: string, ext: string) {
  const stem = name.slice(0, -(ext.length + 1));
  return stem && !stem.startsWith(".") ? stem : "archive";
}

export type ArchiveState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      files: readonly RepoFile[];
      dates: FileDates;
      last: FileCommits;
    };

/** The archive's files from the server's listing at `url`; its folders
 * come from their paths, as a repository's do. */
export function useArchive(url: string): ArchiveState {
  const [state, setState] = useState<ArchiveState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        const body = (await response.json().catch(() => ({}))) as {
          entries?: ArchiveEntry[];
          error?: string;
        };
        if (!response.ok || !body.entries)
          throw new Error(body.error ?? "Unable to load the archive.");
        const files: RepoFile[] = [];
        const dates: Record<string, [number, number]> = {};
        const last: Record<string, [string, string]> = {};
        for (const entry of body.entries) {
          if (entry.type !== "file") continue;
          files.push({
            path: entry.path,
            // The thumbnail cache's key.
            hash: `archive:${url}:${entry.path}@${entry.modified}`,
            size: entry.size,
          });
          dates[entry.path] = [entry.modified, entry.modified];
          last[entry.path] = ["", ""];
        }
        setState({ status: "ready", files, dates, last });
      } catch (error) {
        if (!controller.signal.aborted)
          setState({
            status: "error",
            message: failureText(
              error instanceof Error ? error : "Unable to load the archive.",
            ),
          });
      }
    })();
    return () => controller.abort();
  }, [url]);
  return state;
}
