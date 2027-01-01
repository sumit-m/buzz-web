/** A page of rows, read again when what is asked changes; the rows before stay
 * on screen meanwhile. */
import { useEffect, useRef, useState } from "react";
import type { Rows, Source } from "../../../../server/files/sqlite-types";
import { ask, DatabaseError } from "./client";

export type Failure = { message: string; status: number };

export const failureOf = (error: unknown): Failure => ({
  message: error instanceof Error ? error.message : String(error),
  status: error instanceof DatabaseError ? error.status : 0,
});

export type RowsState = {
  rows?: Rows | undefined;
  /** The rows are those that match some filters. */
  matching?: boolean | undefined;
  error?: Failure | undefined;
  loading: boolean;
};

/** `run` asks for the same rows anew. */
export function useRows(
  database: string,
  source: Source | undefined,
  page: number,
  run = 0,
): RowsState {
  const [state, setState] = useState<RowsState>({ loading: !!source });
  const asked = source && JSON.stringify(source);
  // The rows before are of the same table or query, or they aren't shown.
  const shown = useRef("");
  const of = source && ("sql" in source ? source.sql : source.table);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asked` is `source`; `run` asks again.
  useEffect(() => {
    if (!source) {
      setState({ loading: false });
      return;
    }
    const controller = new AbortController();
    setState((before) => ({
      ...(shown.current === of
        ? { rows: before.rows, matching: before.matching }
        : {}),
      loading: true,
    }));
    ask<Rows>(
      database,
      { op: "rows", page, ...source },
      controller.signal,
    ).then(
      (rows) => {
        if (controller.signal.aborted) return;
        shown.current = of ?? "";
        setState({
          rows,
          matching: "table" in source && !!source.filters?.length,
          loading: false,
        });
      },
      (error) => {
        if (controller.signal.aborted) return;
        shown.current = "";
        setState({ error: failureOf(error), loading: false });
      },
    );
    return () => controller.abort();
  }, [database, asked, page, run]);
  return state;
}
