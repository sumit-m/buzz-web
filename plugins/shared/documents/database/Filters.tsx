/** Which rows of a table show, and the form that adds a condition. */
import { CutHint, Hint } from "../../Hint";
import { type FormEvent, type ReactNode, useState } from "react";
import type { Filter } from "../../../../server/files/sqlite-types";
import { XIcon } from "../../../../src/shared/design-system/icons";
import { Button } from "../../../../src/shared/design-system/ui/Button";
import { Input } from "../../../../src/shared/design-system/ui/Input";
import { Select } from "../../../../src/shared/design-system/ui/Select";
import styles from "./Database.module.css";

export const CONDITIONS: Readonly<Record<Filter["is"], string>> = {
  equals: "equals",
  contains: "contains",
  greater: "greater than",
  less: "less than",
  null: "is NULL",
  filled: "is not NULL",
};
const valued = (is: Filter["is"]) => is !== "null" && is !== "filled";

export function FilterForm({
  columns,
  numbers,
  onAdd,
}: {
  /** One, or those to choose from. */
  columns: readonly string[];
  /** The column holds numbers. */
  numbers: boolean;
  onAdd(filter: Filter): void;
}) {
  const [column, setColumn] = useState(columns[0] ?? "");
  const [is, setIs] = useState<Filter["is"]>(numbers ? "equals" : "contains");
  const [value, setValue] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAdd({ column, is, value: valued(is) ? value : "" });
  };
  return (
    <form className={styles.filterForm} onSubmit={submit}>
      {columns.length > 1 ? (
        <Select
          groups={[
            {
              label: "Columns",
              options: columns.map((name) => ({ value: name, label: name })),
            },
          ]}
          label="Column"
          onValueChange={setColumn}
          size="sm"
          value={column}
          variant="compact"
        />
      ) : (
        <h5 className={styles.heading}>Filter by {column}</h5>
      )}
      <div>
        <Select
          groups={[
            {
              label: "Conditions",
              options: Object.entries(CONDITIONS).map(([key, label]) => ({
                value: key,
                label,
              })),
            },
          ]}
          label="Condition"
          onValueChange={(next) => setIs(next as Filter["is"])}
          size="sm"
          value={is}
          variant="compact"
        />
        {valued(is) ? (
          <Input
            aria-label="Value"
            autoComplete="off"
            autoFocus
            controlSize="sm"
            onValueChange={setValue}
            spellCheck={false}
            value={value}
          />
        ) : null}
      </div>
      <Button size="sm" type="submit" variant="prominent">
        Add filter
      </Button>
    </form>
  );
}

export function FilterChip({
  filter: { column, is, value },
  onRemove,
}: {
  filter: Filter;
  onRemove(): void;
}): ReactNode {
  const said = `${column} ${CONDITIONS[is]}${valued(is) ? ` ${value || "empty text"}` : ""}`;
  return (
    <CutHint text={said}>
      <span className={styles.chip}>
        <strong>{column}</strong> {CONDITIONS[is]}
        {valued(is) ? (
          <>
            {" "}
            <strong>{value || "empty text"}</strong>
          </>
        ) : null}
        <Hint text="Remove filter">
          <button
            aria-label={`Remove filter: ${said}`}
            onClick={onRemove}
            type="button"
          >
            <XIcon size={12} aria-hidden="true" />
          </button>
        </Hint>
      </span>
    </CutHint>
  );
}
