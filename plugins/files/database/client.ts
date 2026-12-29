/** Questions to a SQLite database on the file server (server/files/sqlite.ts),
 * which reads it: the page gets the rows it shows and keeps nothing. */
import type { Question } from "../../../server/files/sqlite-types";
import { inCommunity } from "../../../web/app/community";

/** Where the file at `blob` (its bytes' address) is asked as a database; null
 * for one inside an archive, which can't be. */
export function databaseUrl(blob: string): string | null {
  const [path = "", search] = blob.split("?");
  if (!/\/(repo|folder)\/blob$/.test(path)) return null;
  const query = new URLSearchParams(search);
  query.delete("type");
  query.set("name", "database");
  return `${path.slice(0, -"blob".length)}sqlite?${query}`;
}

export class DatabaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const address = (
  database: string,
  question: Question,
  more: Record<string, string>,
) =>
  `${database}&${new URLSearchParams({ q: JSON.stringify(question), ...more })}`;

/** The answer; `signal` also stops the server's work on it. */
export async function ask<T>(
  database: string,
  question: Question,
  signal: AbortSignal,
): Promise<T> {
  const job = crypto.randomUUID();
  const stop = () =>
    void fetch(inCommunity(`/api/web/repo/sqlite/stop?job=${job}`), {
      method: "POST",
    }).catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  try {
    const response = await fetch(address(database, question, { job }), {
      signal,
    });
    const body = (await response.json().catch(() => ({}))) as T & {
      error?: string;
    };
    if (!response.ok)
      throw new DatabaseError(
        body.error ?? "Unable to load the database.",
        response.status,
      );
    return body;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

/** The answer as a file named `as`. */
export const downloadAddress = (
  database: string,
  question: Question,
  as: string,
) => address(database, question, { as });
