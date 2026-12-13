import { CircleNotchIcon } from "../../src/shared/design-system/icons";
import styles from "./LoadingSpinner.module.css";

/** A spinner that leads a loading message's text, sized to that text. */
export function LoadingSpinner() {
  return (
    <CircleNotchIcon size="1em" aria-hidden="true" className={styles.spinner} />
  );
}
