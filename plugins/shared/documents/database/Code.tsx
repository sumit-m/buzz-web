/** SQL in colour, and the parts of a database's SQL under their headings. */
import { useMemo } from "react";
import { Button } from "../../../../src/shared/design-system/ui/Button";
import {
  CheckIcon,
  CopyIcon,
} from "../../../../src/shared/design-system/icons";
import { useEffect, useState } from "react";
import { coloured } from "./sql";
import styles from "./Database.module.css";

export function Sql({
  names,
  text,
}: {
  names: ReadonlySet<string>;
  text: string;
}) {
  const pieces = useMemo(() => coloured(text, names), [text, names]);
  return pieces.map(({ text: piece, colour }, at) =>
    colour ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: The pieces are the text, in order.
      <span data-sql={colour} key={at}>
        {piece}
      </span>
    ) : (
      piece
    ),
  );
}

export type SqlPart = { title: string; statements: readonly string[] };

export function SqlParts({
  names,
  parts,
}: {
  names: ReadonlySet<string>;
  parts: readonly SqlPart[];
}) {
  return (
    <div className={styles.sql}>
      {parts
        .filter(({ statements }) => statements.length)
        .map(({ title, statements }) => (
          <section aria-label={title} key={title}>
            <h4 className={styles.heading}>{title}</h4>
            <pre className={styles.code}>
              <Sql names={names} text={joined(statements)} />
            </pre>
          </section>
        ))}
    </div>
  );
}

/** Statements of one line stay together; longer ones are set apart. */
const joined = (statements: readonly string[]) =>
  statements.join(statements.some((one) => one.includes("\n")) ? "\n\n" : "\n");

export function CopySql({ parts }: { parts: readonly SqlPart[] }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      onClick={() =>
        void navigator.clipboard
          .writeText(
            `${parts.flatMap(({ statements }) => statements).join("\n\n")}\n`,
          )
          .then(() => setCopied(true))
      }
      size="sm"
      variant="outline-subtle"
    >
      {copied ? (
        <CheckIcon size={16} aria-hidden="true" />
      ) : (
        <CopyIcon size={16} aria-hidden="true" />
      )}
      {copied ? "Copied" : "Copy SQL"}
    </Button>
  );
}
