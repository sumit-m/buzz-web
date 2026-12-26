// A backup file the owner picked to restore from: the tar the dashboard's
// Download makes (`restic dump <snapshot> / --archive tar`). Read in the
// browser before anything is sent: only the entry headers, skipping each
// file's content, until the database dump turns up (`staging/` sorts before
// the large `var/` and `volumes/`). The dump's time is the backup's.

export class NotABackup extends Error {
  constructor() {
    super(
      "This file is not a Buzz backup. Choose one you downloaded from the Dashboard.",
    );
  }
}

const BLOCK = 512;
const CHUNK = 1024 * 1024;
const DUMP = "staging/postgres.dump";

/** Reads `file` in 1 MB windows, so many small entries cost few reads. */
function reader(file: Blob) {
  let start = 0;
  let bytes = new Uint8Array(0);
  return async (offset: number, length: number) => {
    if (offset < start || offset + length > start + bytes.length) {
      start = offset;
      bytes = new Uint8Array(
        await file
          .slice(offset, offset + Math.max(length, CHUNK))
          .arrayBuffer(),
      );
    }
    return bytes.subarray(offset - start, offset - start + length);
  };
}

const text = (bytes: Uint8Array) => {
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
};

/** A numeric field: octal text, or base-256 when its first bit is set. */
function number(field: Uint8Array) {
  if ((field[0] ?? 0) & 0x80) {
    let value = (field[0] ?? 0) & 0x7f;
    for (const byte of field.subarray(1)) value = value * 256 + byte;
    return value;
  }
  const digits = text(field).trim();
  return digits ? Number.parseInt(digits, 8) : 0;
}

/** The header's checksum: its bytes summed, the checksum field as spaces. */
function checksumOk(header: Uint8Array) {
  let sum = 0;
  for (let i = 0; i < BLOCK; i++)
    sum += i >= 148 && i < 156 ? 32 : (header[i] ?? 0);
  return sum === number(header.subarray(148, 156));
}

/** The backup's time (Unix seconds); NotABackup when it isn't one. */
export async function readBackupFile(file: Blob): Promise<{ time: number }> {
  const read = reader(file);
  let offset = 0;
  let longName: string | undefined;
  while (offset + BLOCK <= file.size) {
    const header = await read(offset, BLOCK);
    if (header.every((byte) => byte === 0)) break;
    if (!checksumOk(header)) throw new NotABackup();
    const size = number(header.subarray(124, 136));
    const type = String.fromCharCode(header[156] ?? 0);
    const body = offset + BLOCK;
    offset = body + Math.ceil(size / BLOCK) * BLOCK;
    if (type === "L" || type === "x") {
      // A long name for the next entry: GNU's, or a PAX record's path.
      const content = text(await read(body, size));
      longName =
        type === "L" ? content : /(?:^|\n)\d+ path=([^\n]*)/.exec(content)?.[1];
      continue;
    }
    const prefix = text(header.subarray(345, 500));
    const short = text(header.subarray(0, 100));
    const name = (longName ?? (prefix ? `${prefix}/${short}` : short)).replace(
      /^(\.?\/)+/,
      "",
    );
    longName = undefined;
    if (name === DUMP && size > 0)
      return { time: number(header.subarray(136, 148)) };
  }
  throw new NotABackup();
}
