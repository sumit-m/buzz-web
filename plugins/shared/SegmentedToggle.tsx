/** One choice of a few, as a pill of buttons: the composer's mode switch
 * (0.X's look), shared by every view toggle in our plugins. An option with
 * an icon shows only the icon, its label as name and tooltip. */
import { Hint } from "./Hint";
import type { ReactNode } from "react";
import styles from "./SegmentedToggle.module.css";

export type SegmentedOption<T extends string> = Readonly<{
  value: T;
  label: string;
  icon?: ReactNode;
  testId?: string;
}>;

export function SegmentedToggle<T extends string>({
  disabled,
  label,
  onChange,
  options,
  testId,
  value,
}: {
  disabled?: boolean;
  label: string;
  onChange(value: T): void;
  options: readonly SegmentedOption<T>[];
  testId?: string;
  value: T;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a set of toggle buttons, not a form fieldset
    <div
      aria-label={label}
      className={styles.group}
      data-testid={testId}
      role="group"
    >
      {options.map((option) => (
        <Hint key={option.value} text={option.icon ? option.label : undefined}>
          <button
            aria-label={option.icon ? option.label : undefined}
            aria-pressed={option.value === value}
            className={styles.option}
            data-icon={option.icon ? "" : undefined}
            data-testid={option.testId}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.icon ?? option.label}
          </button>
        </Hint>
      ))}
    </div>
  );
}
