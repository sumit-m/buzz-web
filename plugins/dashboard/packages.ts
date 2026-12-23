import type { Package, Packages } from "./client";

/** A newer release than the installed one; a package that isn't installed
 * has none to take. Tags sort by their date and time; `latest` is older when
 * the server was updated after GitHub was last asked. */
export const outdated = (row: Package) =>
  row.installed !== null && row.latest !== null && row.latest > row.installed;

export const updates = (packages: Packages | null | undefined) =>
  packages?.rows.filter(outdated) ?? [];
