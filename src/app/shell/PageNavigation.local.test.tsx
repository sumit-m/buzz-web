// @vitest-environment jsdom
// LOCAL DIVERGENCE (buzz-web): the sidebar has no Bestie row until an agent
// is set as Bestie.
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { RegisteredPage } from "../../features/pages/service";
import {
  BESTIE_PAGE,
  type BestieMark,
  BestieNavigationContext,
} from "./bestie-context";
import { PageNavigation } from "./PageNavigation";

afterEach(cleanup);

const bestiePage: RegisteredPage = {
  key: BESTIE_PAGE,
  pluginId: "buzz.bestie",
  id: "bestie",
  title: "Bestie",
  revision: "bundled",
  primary: true,
  component: () => null,
};

const sidebar = (mark: BestieMark | undefined) => (
  <BestieNavigationContext value={mark}>
    <PageNavigation
      pages={[bestiePage]}
      selected="buzz.channels/channels"
      onSelect={() => {}}
    />
  </BestieNavigationContext>
);

it("shows the Bestie row only once a Bestie is set", () => {
  const view = render(
    sidebar({ label: "Create an agent", detail: "Bestie", unset: true }),
  );
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  view.rerender(sidebar({ label: "Ada", detail: "Bestie" }));
  expect(screen.getByRole("button", { name: /Ada/ })).toBeInTheDocument();
});
