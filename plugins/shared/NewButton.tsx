/** A page's main action, New something, in the accent colour. */
import type { ComponentProps } from "react";
import { PlusIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import styles from "./NewButton.module.css";

export function NewButton({
  label,
  ...props
}: Omit<
  ComponentProps<typeof Button>,
  "aria-label" | "children" | "className" | "shape" | "size" | "variant"
> & {
  label: string;
}) {
  return (
    <span className={styles.accent}>
      <Button
        {...props}
        aria-label={label}
        shape="control"
        size="sm"
        variant="prominent"
      >
        <PlusIcon size={16} aria-hidden="true" />
        <span>{label}</span>
      </Button>
    </span>
  );
}
