/** The field in place of an item's name while it is renamed, in a Folder and a
 * repository alike. */
import { useEffect, useRef, useState } from "react";
import styles from "./Files.module.css";
import type { Entry } from "../shared/file-server/paths";

export function NameField({
  entry,
  onCancel,
  onRename,
  problemWith,
}: {
  entry: Entry;
  onCancel(): void;
  onRename(name: string): Promise<void> | void;
  /** What keeps the item from taking `name`, if anything. */
  problemWith(name: string): string | undefined;
}) {
  const [name, setName] = useState(entry.name);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const save = async () => {
    const trimmed = name.trim();
    if (trimmed === entry.name) return onCancel();
    const problem = problemWith(trimmed);
    if (problem) return setError(problem);
    setPending(true);
    try {
      await onRename(trimmed);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setPending(false);
    }
  };
  return (
    <span className={styles.nameField}>
      <input
        aria-label={`Rename ${entry.name}`}
        ref={field}
        value={name}
        disabled={pending}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        onFocus={(event) => {
          const dot = entry.type === "file" ? name.lastIndexOf(".") : -1;
          event.target.setSelectionRange(0, dot > 0 ? dot : name.length);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") void save();
          if (event.key === "Escape") {
            event.stopPropagation();
            onCancel();
          }
        }}
        onBlur={() => {
          if (!pending && !error) void save();
        }}
      />
      {error ? (
        <span className={`text-caption ${styles.error}`} role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
