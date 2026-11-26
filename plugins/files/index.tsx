/** The Files page: repository folders as tiles, and images and videos beside
 * their info sidebar. The browser counterpart of 0.X's repository Files tab. */
import type { PluginModule } from "../../src/plugins/api";
import { FilesPage, PAGE_ID, parseFilesRoute } from "./Browser";

export const inject = ["pages", "relay", "navigation", "conversation"];
export const apply: PluginModule["apply"] = (ctx) => {
  ctx.pages.register({
    id: PAGE_ID,
    title: "Files",
    layout: "workspace",
    primary: true,
    route: {
      version: 1,
      validate: (params) => parseFilesRoute(params) !== null,
    },
    component: (props) => (
      <FilesPage
        {...props}
        conversation={ctx.conversation}
        open={ctx.navigation.open}
        relay={ctx.relay}
      />
    ),
  });
};
