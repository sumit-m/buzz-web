// Stands in for src/bundled/repos/RepoPage.tsx where the repository page
// registers it (web/vite.config.ts, APP_HOOKS). A repository opens in the
// Files page's repository view, 0.X's (plugins/files/RepositoryPage.tsx):
// the visit resolves there, so Back never returns to a page that would
// forward again. Tasks and reviews open there too.
import { useLayoutEffect } from "react";
import { RepoPage as UpstreamRepoPage } from "../../src/bundled/repos/RepoPage";
import type { PageProps } from "../../src/features/pages/service";
import { parseEntityRoute } from "../../src/features/repos/routes";
import { type FilesRoute, filesTarget } from "../../plugins/files/Browser";

export * from "../../src/bundled/repos/RepoPage";

const TABS = {
  files: undefined,
  commits: "commits",
  issues: "tasks",
  prs: "review",
  contributors: "contributors",
  channels: "channels",
} as const;

export function RepoPage(props: Parameters<typeof UpstreamRepoPage>[0]) {
  const navigation: PageProps["navigation"] = props.navigation;
  const target = navigation?.target;
  const route =
    target?.kind === "page" ? parseEntityRoute(target.route?.params) : null;
  // A repository, or one of its tasks or reviews, opens in the Files view.
  const repository: FilesRoute | null = !route
    ? null
    : route.type === "repo"
      ? (() => {
          const tab = route.tab ? TABS[route.tab] : "overview";
          return {
            owner: route.owner,
            dtag: route.dtag,
            ...(tab ? { tab } : {}),
            ...(route.commit ? { commit: route.commit } : {}),
          };
        })()
      : {
          owner: route.owner,
          dtag: route.dtag,
          tab: route.type === "pr" ? "review" : "tasks",
          item: route.id,
        };
  const scope = target?.kind === "page" ? target.scope : undefined;
  useLayoutEffect(() => {
    if (repository)
      navigation?.resolve(filesTarget(repository, scope ?? undefined));
  });
  return repository ? null : <UpstreamRepoPage {...props} />;
}
