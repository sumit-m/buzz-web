/** What changed between two texts of a file, as a patch; undefined when there
 * is too much of it. */
import { createPatch, FILE_HEADERS_ONLY } from "diff";

const DIFF_MS = 2_000;

export const textPatch = (path: string, before: string, after: string) =>
  createPatch(path, before, after, undefined, undefined, {
    context: 3,
    timeout: DIFF_MS,
    headerOptions: FILE_HEADERS_ONLY,
  });
