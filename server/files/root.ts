import { homedir } from "node:os";
import { join } from "node:path";

/** What the server keeps while in use: clones, and copies of databases another
 * program is writing. Emptied when it starts and when it ends. */
export const ROOT =
  process.env.BUZZ_FILES_DIR ?? join(homedir(), ".cache", "buzz-files");
