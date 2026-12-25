import { expect, test, vi } from "vitest";
import { createMemoryHistory } from "../../src/features/navigation/history";
import type { OpenTarget } from "../../src/features/navigation/targets";
import { createNavigationController, guardPage } from "./departure";

const page = (path: string): OpenTarget => ({
  version: 1,
  kind: "page",
  pluginId: "example.files",
  pageId: "files",
  route: { version: 1, params: { path } },
});
const settings: OpenTarget = { version: 1, kind: "settings" };

function editing() {
  const host = createNavigationController(createMemoryHistory());
  const { navigation } = host;
  const here = () => navigation.snapshot().entry.target;
  void navigation.open(page("notes.md"));
  const asked: ((proceed: boolean) => void)[] = [];
  const release = guardPage((decide) => asked.push(decide));
  return { asked, here, host, navigation, release };
}

test("keeps a page with unsaved work until its member gives it up", () => {
  const { asked, here, navigation, release } = editing();
  void navigation.open(page("other.md"));
  expect(here()).toMatchObject(page("notes.md"));
  asked.shift()?.(false);
  expect(here()).toMatchObject(page("notes.md"));

  navigation.back();
  expect(here()).toMatchObject(page("notes.md"));
  asked.shift()?.(false);

  void navigation.open(page("other.md"));
  asked.shift()?.(true);
  expect(here()).toMatchObject(page("other.md"));

  release();
  void navigation.open(page("third.md"));
  expect(asked).toEqual([]);
  expect(here()).toMatchObject(page("third.md"));
});

test("lets Settings open over the page, and asks after Settings has", () => {
  const { asked, here, host, navigation } = editing();
  void navigation.open(settings);
  expect(here().kind).toBe("settings");
  expect(asked).toEqual([]);

  const shell = vi.fn((_next: OpenTarget, decide: (go: boolean) => void) => {
    decide(true);
    return true;
  });
  const releaseShell = host.guardDeparture(shell);
  void navigation.open(page("other.md"));
  expect(shell).toHaveBeenCalled();
  expect(here().kind).toBe("settings");
  asked.shift()?.(true);
  expect(here()).toMatchObject(page("other.md"));

  releaseShell();
  void navigation.open(page("third.md"));
  expect(asked).toHaveLength(1);
});
