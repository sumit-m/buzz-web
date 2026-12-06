import { describe, expect, it } from "vitest";
import { NotABackup, readBackupFile } from "./backup-file";

/** A ustar entry: header plus content padded to 512 bytes. */
function entry(name: string, content: Uint8Array, mtime = 0, type = "0") {
  const header = new Uint8Array(512);
  const put = (at: number, value: string) =>
    header.set(new TextEncoder().encode(value), at);
  put(0, name);
  put(100, "0000644\0");
  put(124, `${content.length.toString(8).padStart(11, "0")}\0`);
  put(136, `${mtime.toString(8).padStart(11, "0")}\0`);
  put(156, type);
  put(257, "ustar\u000000");
  header.fill(32, 148, 156);
  const sum = header.reduce((total, byte) => total + byte, 0);
  put(148, `${sum.toString(8).padStart(6, "0")}\0 `);
  const padded = new Uint8Array(Math.ceil(content.length / 512) * 512);
  padded.set(content);
  return [header, padded];
}

const bytes = (value: string) => new TextEncoder().encode(value);
const tar = (...entries: Uint8Array[][]) =>
  new Blob([...entries.flat(), new Uint8Array(1024)] as BlobPart[]);

describe("readBackupFile", () => {
  it("finds the backup's time past long-named entries", async () => {
    const long = `srv/buzz-folders/${"a".repeat(150)}`;
    const pax = bytes(`${long.length + 9} path=${long}\n`);
    const file = tar(
      entry("etc/buzz-agents/agents.toml", bytes("[agents]")),
      entry("PaxHeaders/x", pax, 0, "x"),
      entry("ignored", bytes("a file")),
      entry("staging/manifest.txt", bytes("image x")),
      entry("staging/postgres.dump", bytes("PGDMP"), 1_796_009_400),
    );
    expect(await readBackupFile(file)).toEqual({ time: 1_796_009_400 });
  });

  it("refuses what isn't a Buzz backup", async () => {
    await expect(
      readBackupFile(new Blob(["not a tar".repeat(100)])),
    ).rejects.toThrow(NotABackup);
    await expect(
      readBackupFile(tar(entry("notes.txt", bytes("hello")))),
    ).rejects.toThrow(NotABackup);
  });
});
