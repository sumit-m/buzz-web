/** The board page's address. */
import type {
  JsonValue,
  OpenTarget,
} from "../../src/features/navigation/targets";

export const PLUGIN_ID = "buzz-web.board";
export const PAGE_ID = "board";

export const VIEWS = ["overview", "board", "modules", "labels"] as const;
export type ViewName = (typeof VIEWS)[number];

/** `project` is the one shown: without it, the first view is Overview, of
 * all of them (with it, that project's Summary), and
 * the other pages are about the last one shown. `task` opens its panel. */
export type BoardRoute = {
  view: ViewName;
  project?: string;
  task?: string;
};

const ID = /^[0-9a-f-]{1,64}$/;

export function parseRoute(params: JsonValue | undefined): BoardRoute | null {
  if (!params || typeof params !== "object" || Array.isArray(params))
    return null;
  const { view, project, task } = params as Record<string, unknown>;
  if (
    !VIEWS.includes(view as ViewName) ||
    ![project, task].every(
      (id) => id === undefined || (typeof id === "string" && ID.test(id)),
    )
  )
    return null;
  return {
    view: view as ViewName,
    ...(project ? { project: project as string } : {}),
    ...(task ? { task: task as string } : {}),
  };
}

export const boardTarget = (route: BoardRoute): OpenTarget => ({
  version: 1,
  kind: "page",
  pluginId: PLUGIN_ID,
  pageId: PAGE_ID,
  route: { version: 1, params: route },
});

/** The route `target` opens here, or null when it is another page. */
export const routeOf = (target: OpenTarget | undefined): BoardRoute | null =>
  target?.kind === "page" &&
  target.pluginId === PLUGIN_ID &&
  target.pageId === PAGE_ID
    ? (parseRoute(target.route?.params) ?? { view: "overview" })
    : null;
