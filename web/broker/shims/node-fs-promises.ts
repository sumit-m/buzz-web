// node:fs/promises for the broker, over the in-memory file system.
import { promises } from "./node-fs.ts";

export const { mkdtemp, rm, stat, lstat, realpath, open, readFile, writeFile } =
  promises;
export default promises;
