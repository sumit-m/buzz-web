import { relativeTimestamp } from "../../src/shared/relative-timestamp";

/** "4 days ago", and the date alone past a week, as 0.X's lists. */
export const timeAgo = (unixSeconds: number) =>
  relativeTimestamp(unixSeconds).replace(/^on /, "");
