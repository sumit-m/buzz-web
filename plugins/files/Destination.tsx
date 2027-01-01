/** Where Move puts an item, in a Folder and a repository alike: every
 * folder there is, and a box to type any other, which is then made. */
import type { CSSProperties } from "react";
import { FolderOpenIcon } from "../../src/shared/design-system/icons/index";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import styles from "./Files.module.css";
import { fileName } from "../shared/file-server/paths";

/** A typed destination as its folders' names. */
export const destinationParts = (typed: string) =>
  typed
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);

export function Destination({
  dirs,
  disabled,
  error,
  onChange,
  root,
  value,
}: {
  /** Folder paths, without a closing slash. */
  dirs: readonly string[];
  disabled: boolean;
  error: string | undefined;
  onChange(value: string): void;
  /** What the top is called. */
  root: string;
  value: string;
}) {
  const chosen = destinationParts(value).join("/");
  return (
    <>
      <div className={styles.moveList} role="listbox" aria-label="Folders">
        {["", ...dirs].map((dir) => (
          <button
            aria-selected={chosen === dir}
            className={styles.moveRow}
            disabled={disabled}
            style={
              { "--depth": dir ? dir.split("/").length : 0 } as CSSProperties
            }
            key={dir || "(top)"}
            onClick={() => onChange(dir)}
            role="option"
            type="button"
          >
            <FolderOpenIcon size={14} aria-hidden="true" />
            {dir ? fileName(dir) : root}
          </button>
        ))}
      </div>
      <Field
        label="Destination"
        description="Destination folder is created if it does not exist."
        error={error}
      >
        <Input
          placeholder="drafts/2026/may"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
    </>
  );
}
