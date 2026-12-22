/** Tasks: the viewer's own boards. A sidebar card and one page, on the board
 * service beside the relay (sumit-m/buzz-board, OpenBoard's core); a server
 * without it shows no card. */
import type { PluginModule } from "../../src/plugins/api";
import { MagnifyingGlassIcon } from "../../src/shared/design-system/icons/index";
import { followCommunities } from "../../web/app/community";
import { followAgents } from "./agents";
import { createBoardPage } from "./BoardPage";
import { boardTarget, PAGE_ID, parseRoute } from "./page";
import { BoardCard } from "./SidebarCard";
import { boardState, followIdentity, watchVisibility } from "./store";
import { setSearching, startAfresh } from "./view";

export const inject = [
  "pages",
  "relay",
  "navigation",
  "communityReader",
  "sidebarSections",
  "panels",
];

const SHOWN = {};
const HIDDEN = { hidden: true };

export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  ctx.effect(() => watchVisibility());
  ctx.effect(() => followAgents(ctx.relay));
  ctx.effect(() => {
    const follow = () => {
      const relay = ctx.relay.snapshot();
      // Connecting again keeps the board; only another identity, or none,
      // puts it away.
      if (relay.status === "connecting" || relay.status === "error") return;
      const changed = followIdentity(
        relay.status === "ready" && relay.viewer
          ? `${relay.origin} ${relay.viewer}`
          : undefined,
      );
      if (changed) startAfresh();
    };
    follow();
    const stop = ctx.relay.subscribe(follow);
    return () => {
      stop();
      followIdentity(undefined);
    };
  });
  ctx.sidebarSections?.registerCard?.({
    id: "tasks",
    title: "Tasks",
    actions: [
      {
        id: "search",
        label: "Search tasks",
        icon: <MagnifyingGlassIcon size={16} />,
        onSelect: async () => {
          await ctx.navigation.open(boardTarget({ view: "board" }));
          setSearching(true);
        },
      },
    ],
    state: {
      subscribe: boardState.subscribe,
      snapshot: () =>
        boardState.snapshot().status === "ready" ? SHOWN : HIDDEN,
    },
    component: BoardCard,
  });
  ctx.pages.register({
    id: PAGE_ID,
    title: "Tasks",
    layout: "workspace",
    conversationNavigation: true,
    route: {
      version: 1,
      validate: (params) => parseRoute(params) !== null,
    },
    component: createBoardPage({
      open: ctx.navigation.open,
      relay: ctx.relay,
      useSplit: ctx.panels.ui.useSplit,
    }),
  });
};
