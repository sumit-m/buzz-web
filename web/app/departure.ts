// Stands in for src/features/navigation/controller.ts where the navigation
// service creates its controller (web/vite.config.ts, APP_HOOKS). Upstream has
// one place to ask before leaving, which the shell keeps for Settings' own
// drafts. Here a page of ours can ask too, after the shell has.
import {
  createNavigationController as create,
  type Navigation,
} from "../../src/features/navigation/controller";
import {
  coversWorkspace,
  type OpenTarget,
  targetKey,
  withoutJoin,
} from "../../src/features/navigation/targets";

export * from "../../src/features/navigation/controller";

type Decide = (proceed: boolean) => void;
type Guard = (next: OpenTarget, decide: Decide) => boolean;

let page: Guard | undefined;
let host: { install(): void; navigation: Navigation } | undefined;

export function createNavigationController(...args: Parameters<typeof create>) {
  const controller = create(...args);
  let shell: Guard | undefined;
  let release: (() => void) | undefined;
  const ask: Guard = (next, decide) => {
    const afterShell: Decide = (proceed) => {
      if (!proceed || !page?.(next, decide)) decide(proceed);
    };
    return shell?.(next, afterShell) || page?.(next, decide) || false;
  };
  const install = () => {
    release?.();
    release =
      shell || page
        ? controller.guardDeparture((next, decide) => ask(next, decide))
        : undefined;
  };
  host = { install, navigation: controller.navigation };
  return {
    ...controller,
    guardDeparture(guard: Guard) {
      shell = guard;
      install();
      return () => {
        if (shell !== guard) return;
        shell = undefined;
        install();
      };
    },
  };
}

/** Holds the page on screen when something else is opened, until `ask`'s
 * `decide` is called: true leaves, false stays. What opens over the page,
 * such as Settings, doesn't leave it. Returns the release. */
export function guardPage(ask: (decide: Decide) => void) {
  if (!host) return () => {};
  const here = targetKey(withoutJoin(host.navigation.snapshot().entry.target));
  const guard: Guard = (next, decide) => {
    if (coversWorkspace(next) || targetKey(next) === here) return false;
    ask(decide);
    return true;
  };
  page = guard;
  host.install();
  return () => {
    if (page !== guard) return;
    page = undefined;
    host?.install();
  };
}
