import { memo } from "react";
import { layJson } from "./json";
import { interrupt, type Entry, traceOf } from "./session";
import styles from "./Terminal.module.css";

/** Larger output is shown as it came: colouring it would hold up the page. */
const MAX_COLOURED = 200_000;

function Json({ text, columns }: { text: string; columns: number }) {
  const pieces =
    text.length <= MAX_COLOURED ? layJson(text, columns) : undefined;
  if (!pieces) return text;
  return pieces.map(({ text, kind }, index) =>
    kind ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: The pieces of one finished output never move.
      <span key={index} className={styles[kind]}>
        {text}
      </span>
    ) : (
      text
    ),
  );
}

export const Output = memo(function Output({
  entry,
  columns,
  trace,
}: {
  entry: Entry;
  columns: number;
  trace: boolean;
}) {
  const { line, out, err, note, running, interrupted } = entry;
  return (
    <div className={styles.entry}>
      <div className={styles.typed}>
        <span className={styles.prompt} aria-hidden="true">
          ${" "}
        </span>
        <span>
          {line}
          {interrupted && !running && <span className={styles.muted}>^C</span>}
        </span>
      </div>
      {out && (
        <div>
          {running ? out : <Json text={out.trimEnd()} columns={columns} />}
        </div>
      )}
      {err && <div className={styles.error}>{err.trimEnd()}</div>}
      {note && <div className={styles.error}>{note}</div>}
      {running && (
        <div className={styles.running}>
          Running
          <button type="button" className={styles.stop} onClick={interrupt}>
            Stop
          </button>
        </div>
      )}
      {trace && entry.ms !== undefined && (
        <div className={styles.trace}>{traceOf(entry)}</div>
      )}
    </div>
  );
});
