// The owner's Dashboard: one page for the community's owner, how the server
// is doing, what the community does, where the disk goes, and the backups. It
// opens from the server icon in the account row (Tile.tsx), shown only to the
// owner; the metrics come from buzz-agents' API (client.ts), which the
// server gathers every minute.
import type { PluginModule } from "../../src/plugins/api";
import { registerAccountTile } from "../../web/app/account-tile";
import { followCommunities } from "../../web/app/community";
import { createDashboardPage } from "./DashboardPage";
import { createTile } from "./Tile";

export const inject = ["communityReader"];

const PAGE_ID = "dashboard";

export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  const pluginId = ctx.pluginOwner?.id ?? "buzz-web.dashboard";
  ctx.pages.register({
    id: PAGE_ID,
    title: "Dashboard",
    layout: "document",
    conversationNavigation: true,
    component: createDashboardPage({
      open: ctx.navigation.open,
      reader: ctx.communityReader,
    }),
  });
  const open = () =>
    ctx.navigation.open({
      version: 1,
      kind: "page",
      pluginId,
      pageId: PAGE_ID,
    });
  ctx.effect(() =>
    registerAccountTile(
      "dashboard",
      createTile(ctx.communityReader, `${pluginId}/${PAGE_ID}`, open),
    ),
  );
};
