/**
 * A copy of a generated image or video and its sidecar, saved into one of
 * the channel's repositories or Folders: the same bytes the message holds,
 * wherever the file was saved before. Nothing already there is replaced.
 */
import { sidecarPathFor } from "../shared/file-server/paths";
import { saveToRepository } from "../shared/file-server/client";
import { makeFolder, uploadFile } from "../shared/file-server/folders";
import { parseRepoValue } from "../shared/file-server/relocate";

/** Where the picker's value saves to, and how the place reads. */
export type SaveTarget =
  | { kind: "repo"; owner: string; dtag: string; folder: string }
  | { kind: "folder"; name: string; folder: string };

/** `<owner>/<dtag>:<folder>` or `folder:<name>:<folder>`, as
 * plugins/shared/RepoPicker.tsx gives them. */
export function parseSaveTarget(value: string): SaveTarget | null {
  const shared = value.match(/^folder:([^:]+):(.*)$/);
  if (shared?.[1])
    return { kind: "folder", name: shared[1], folder: shared[2] ?? "" };
  const repo = parseRepoValue(value);
  return repo?.owner
    ? { kind: "repo", owner: repo.owner, dtag: repo.dtag, folder: repo.folder }
    : null;
}

export type SavedCopy = Readonly<{
  name: string;
  media: Blob;
  sidecar: Blob;
  author: string;
  message: string | undefined;
}>;

const taken = (error: unknown) =>
  (error as { exists?: boolean }).exists === true ||
  (error as { status?: number }).status === 409;

/** Saves the copy; false when a file of that name is already there. */
export async function saveCopy(
  target: SaveTarget,
  { name, media, sidecar, author, message }: SavedCopy,
): Promise<boolean> {
  if (target.kind === "repo") {
    try {
      await saveToRepository(target, {
        folder: target.folder,
        name,
        media,
        sidecar,
        author,
        message,
      });
      return true;
    } catch (error) {
      if ((error as { exists?: boolean }).exists) return false;
      throw error;
    }
  }
  const parts = target.folder.split("/").filter(Boolean);
  for (let depth = 1; depth <= parts.length; depth++)
    await makeFolder(target.name, parts.slice(0, depth).join("/")).catch(
      (error: unknown) => {
        if (!taken(error)) throw error;
      },
    );
  try {
    await uploadFile(target.name, target.folder, media, name);
  } catch (error) {
    if (taken(error)) return false;
    throw error;
  }
  await uploadFile(target.name, target.folder, sidecar, sidecarPathFor(name), {
    replace: true,
  });
  return true;
}
