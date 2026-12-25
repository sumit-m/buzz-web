/** A Git patch cut into its files, to tell those a diff can be drawn for from
 * those it can't: pictures and other binaries, renames, empty files. */
import { gitPatch } from "../../src/bundled/diffs/parse";

export type PatchFile = Readonly<{
  path: string;
  /** Its path before, for a moved or renamed one. */
  from?: string;
  change: "Added" | "Changed" | "Deleted" | "Moved" | "Renamed";
  text: string;
}>;

/** The path in `diff --git a/x b/x`, where both are the same but for a
 * rename, which names its own. */
function headerPath(line: string) {
  const names = line.slice("diff --git a/".length);
  const half = (names.length - " b/".length) / 2;
  return names.slice(0, half) === names.slice(-half)
    ? names.slice(-half)
    : (names.split(" b/").at(-1) ?? names);
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

export function patchFiles(patch: string): PatchFile[] {
  return gitPatch(patch)
    .split(/^(?=diff --git )/m)
    .filter((text) => text.startsWith("diff --git "))
    .map((text) => {
      const head = text.split(/^@@/m, 1)[0] ?? "";
      const line = (start: string) =>
        head
          .split("\n")
          .find((candidate) => candidate.startsWith(start))
          ?.slice(start.length)
          .split("\t")[0];
      const from = line("rename from ");
      const renamed = line("rename to ");
      return {
        ...(from ? { from } : {}),
        path:
          renamed ?? line("+++ b/") ?? headerPath(head.split("\n")[0] ?? ""),
        change: line("new file mode")
          ? "Added"
          : line("deleted file mode")
            ? "Deleted"
            : from && renamed
              ? folderOf(from) === folderOf(renamed)
                ? "Renamed"
                : "Moved"
              : "Changed",
        text,
      };
    });
}
