// Stands in for src/bundled/repos/RepoPage.tsx where the repository page
// registers it (web/vite.config.ts, APP_HOOKS). A repository opens in the
// Files page's repository view, 0.X's (plugins/files/RepositoryPage.tsx):
// the visit resolves there, so Back never returns to a page that would
// forward again. Tasks and reviews open there too.
import { useLayoutEffect } from "react";
import { RepoPage as UpstreamRepoPage } from "../../src/bundled/repos/RepoPage";
import type { PageProps } from "../../src/features/pages/service";
import { parseEntityRoute } from "../../src/features/repos/routes";
import { filesTarget } from "../../plugins/files/Browser";
import { entityRoute } from "../../plugins/files/page";
import { useGuest } from "./guest";

export * from "../../src/bundled/repos/RepoPage";

export function RepoPage(props: Parameters<typeof UpstreamRepoPage>[0]) {
  const navigation: PageProps["navigation"] = props.navigation;
  const target = navigation?.target;
  const route =
    target?.kind === "page" ? parseEntityRoute(target.route?.params) : null;
  const guest = useGuest();
  // A repository, or one of its tasks or reviews, opens in the Files view.
  const repository = route ? entityRoute(route) : null;
  const forwards = guest || repository !== null;
  const scope = target?.kind === "page" ? target.scope : undefined;
  useLayoutEffect(() => {
    if (forwards)
      navigation?.resolve(filesTarget(repository, scope ?? undefined));
  });
  return forwards ? null : <UpstreamRepoPage {...props} />;
}
