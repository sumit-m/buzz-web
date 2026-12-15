// Agents change what is in their Folders at any moment, so the file server
// never looks a path up twice: it opens a file or folder, checks where the
// open handle really is, and then works through that handle. A path reached
// through `via` resolves from the handle itself, for this process and for
// the programs it starts.
import { constants } from "node:fs";
import { type FileHandle, mkdir, open, readlink } from "node:fs/promises";
import { sep } from "node:path";

const { O_RDONLY, O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, O_NOCTTY } = constants;
const READ = O_RDONLY | O_NONBLOCK | O_NOCTTY;
const GONE = new Set(["ENOENT", "ENOTDIR", "ELOOP"]);

/** The open file or folder itself, or `leaf` in the open folder. */
export const via = (handle: FileHandle, leaf?: string) =>
  `/proc/${process.pid}/fd/${handle.fd}${leaf === undefined ? "" : `/${leaf}`}`;

/** Where an open file or folder really is. */
export const realOf = (handle: FileHandle) =>
  readlink(`/proc/self/fd/${handle.fd}`);

export const within = (root: string, real: string) =>
  real === root || real.startsWith(root + sep);

/** `path` opened, links followed; null when it is not there (or, for a
 * folder, is not one). */
export async function openPath(path: string, folder = false) {
  try {
    return await open(path, READ | (folder ? O_DIRECTORY : 0));
  } catch (error) {
    if (GONE.has((error as NodeJS.ErrnoException).code ?? "")) return null;
    throw error;
  }
}

/** `name` in the open folder `dir`, never through a link; null when it is
 * not there, is a link, or (for a folder) is not one. */
export async function openChild(dir: FileHandle, name: string, folder = false) {
  try {
    return await open(
      via(dir, name),
      READ | O_NOFOLLOW | (folder ? O_DIRECTORY : 0),
    );
  } catch (error) {
    if (GONE.has((error as NodeJS.ErrnoException).code ?? "")) return null;
    throw error;
  }
}

/** The folders `parts` under the open folder `dir`, each made where missing
 * when `make`, never through a link: the last one open (to be closed by the
 * caller), or null when a file or a link is in the way. */
export async function openFolders(
  dir: FileHandle,
  parts: readonly string[],
  make: boolean,
): Promise<FileHandle | null> {
  let at = await open(via(dir), READ | O_DIRECTORY);
  try {
    for (const part of parts) {
      let next = await openChild(at, part, true);
      if (!next && make) {
        await mkdir(via(at, part), { mode: 0o770 }).catch((error) => {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        });
        next = await openChild(at, part, true);
      }
      await at.close();
      if (!next) return null;
      at = next;
    }
    return at;
  } catch (error) {
    await at.close().catch(() => {});
    throw error;
  }
}
