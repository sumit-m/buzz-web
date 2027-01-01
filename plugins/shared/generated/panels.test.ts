import { expect, test } from "vitest";
import { parsePanel } from "./panels";

const event = (content: string, d = "buzz-composer") => ({
  pubkey: "a".repeat(64),
  kind: 30078,
  created_at: 1,
  content,
  tags: [["d", d]],
});
const panel = JSON.stringify({
  v: 1,
  harness: "mage",
  label: "Mage",
  composer: {
    modes: [{ id: "image", label: "Image" }],
    controls: [{ id: "preset", kind: "preset", label: "Preset" }],
  },
});

test("reads an agent's published panel, as mage-agent writes it", () => {
  expect(parsePanel(event(panel))).toMatchObject({
    harnessId: "mage",
    label: "Mage",
    composer: { controls: [{ id: "preset", options: [] }] },
  });
});

test("ignores other app data and unreadable panels", () => {
  expect(parsePanel(event(panel, "buzz-read-state"))).toBeNull();
  expect(parsePanel(event("{"))).toBeNull();
  expect(
    parsePanel(event(JSON.stringify({ v: 2, harness: "mage" }))),
  ).toBeNull();
});

test("drops malformed pieces of a panel and keeps the rest", () => {
  const parsed = parsePanel(
    event(
      JSON.stringify({
        v: 1,
        harness: "mage",
        composer: {
          modes: [{ id: "image", label: "Image" }, null, { id: 1 }],
          controls: [
            {
              id: "model",
              kind: "list",
              label: "Model",
              when: "everything",
              default: 3,
              options: [
                { value: "a", label: "A", size: "big" },
                null,
                { value: 1 },
              ],
            },
            { kind: "list", label: "No id" },
            "control",
          ],
        },
      }),
    ),
  );
  expect(parsed?.composer).toEqual({
    modes: [{ id: "image", label: "Image" }],
    controls: [
      {
        id: "model",
        kind: "list",
        label: "Model",
        options: [{ value: "a", label: "A" }],
      },
    ],
  });
});
