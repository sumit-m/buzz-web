/** What the pages that list things as cards have in common: repositories and
 * Folders in Files, and the Agents page. */
import { SearchToolbar } from "../../src/shared/design-system/ui/SearchToolbar";
import { Select } from "../../src/shared/design-system/ui/Select";
import styles from "./ListCard.module.css";

export { styles as listCard };

/** Search and order above a list of cards. */
export function ListToolbar<T extends string>({
  onQuery,
  onSort,
  placeholder,
  query,
  sort,
  sorts,
}: {
  onQuery(query: string): void;
  onSort(sort: T): void;
  placeholder: string;
  query: string;
  sort: T;
  sorts: readonly { value: T; label: string }[];
}) {
  return (
    <SearchToolbar
      label={placeholder}
      placeholder={placeholder}
      value={query}
      onValueChange={onQuery}
    >
      <div className={styles.sort}>
        <span aria-hidden="true">Sort</span>
        <Select
          label="Sort"
          variant="compact"
          value={sort}
          groups={[{ label: "", options: sorts }]}
          onValueChange={(next) => onSort(next as T)}
        />
      </div>
    </SearchToolbar>
  );
}
