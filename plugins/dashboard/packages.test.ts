import { expect, test } from "vitest";
import { updates } from "./packages";

const row = (
  name: string,
  installed: string | null,
  latest: string | null,
) => ({
  name,
  installed,
  latest,
});

test("a package needs an update only when installed and behind its latest", () => {
  const packages = {
    checked: 1,
    rows: [
      row(
        "relay",
        "relay-2026.12.11-2037-3d2d3fe",
        "relay-2026.12.11-2037-3d2d3fe",
      ),
      row("web", "web-2026.12.11-2022-8277155", "web-2026.12.12-0930-a41c0d2"),
      row(
        "agents",
        "agents-2026.12.23-0904-c5b314c",
        "agents-2026.12.22-1705-f2ef3e5",
      ),
      row("mage", "mage-2026.12.11-2024-f172e59", null),
      row("gpt-image", null, "gpt-image-2026.12.11-2024-5648fac"),
    ],
  };
  expect(updates(packages).map((entry) => entry.name)).toEqual(["web"]);
  expect(updates(null)).toEqual([]);
});
