/** A page's lists as pills, each with how many it holds once that is known. */
import { Tabs } from "../../src/shared/design-system/ui/Tabs";
import styles from "./CountedTabs.module.css";

export function CountedTabs({
  items,
  label,
  onChange = () => {},
  value,
}: {
  items: readonly { value: string; label: string; count?: number }[];
  label: string;
  onChange?(value: string): void;
  value: string;
}) {
  return (
    <Tabs
      variant="capsule"
      label={label}
      value={value}
      onValueChange={onChange}
      items={items.map(({ count, ...item }) => ({
        ...item,
        trailing:
          count === undefined ? undefined : (
            <span className={styles.count}>{count}</span>
          ),
      }))}
    />
  );
}
