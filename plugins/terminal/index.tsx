// The Terminal: `buzz` commands run as the person, in a drawer at the bottom
// of every page. The server runs them (server/terminal) and the broker signs
// for them (web/broker/terminal.ts); the key stays in the browser.
import { useSyncExternalStore } from "react";
import type { Navigation } from "../../src/features/navigation/controller";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import { useChannelList } from "../../src/features/relay/react";
import {
  formatBinding,
  isApplePlatform,
} from "../../src/features/shortcuts/format";
import type { PluginModule } from "../../src/plugins/api";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { communityOrigin, followCommunities } from "../../web/app/community";
import { TerminalIcon } from "../../web/app/terminal-icon";
import { registerShellDrawer } from "../../web/app/shell-drawer";
import { profileName, useProfiles } from "../shared/profiles";
import { useRelay } from "../shared/relay";
import { isOn } from "./client";
import { Drawer } from "./Drawer";
import { reset } from "./session";
import { createStore } from "../shared/store";
import type { Channel } from "./suggest";
import { view } from "./view";

export const inject = ["communityReader", "relay", "navigation", "shortcuts"];

const TOGGLE = { key: "j", mod: true } as const;

function createDrawer(
  relay: RelayData,
  navigation: Navigation,
  hide: () => void,
) {
  function Session({
    session,
    viewer,
    keys,
  }: {
    session: RelaySession;
    viewer: string | undefined;
    keys: string;
  }) {
    const list = useChannelList(session.channels);
    const profiles = useProfiles(session, viewer ? [viewer] : []);
    const { target } = useSyncExternalStore(
      navigation.subscribe,
      navigation.snapshot,
    ).entry;
    return (
      <Drawer
        name={viewer && profileName(profiles, viewer)}
        channel={target.kind === "conversation" ? target.channelId : undefined}
        channels={
          (list.status === "ready" ? list.channels : []) as readonly Channel[]
        }
        toggleKeys={keys}
        onHide={hide}
      />
    );
  }
  return function TerminalDrawer({ keys }: { keys: string }) {
    const { session, viewer } = useRelay(relay);
    return session ? (
      <Session session={session} viewer={viewer} keys={keys} />
    ) : null;
  };
}

export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  const server = createStore({ on: false });
  const keys = formatBinding(TOGGLE, isApplePlatform(navigator.platform)).text;

  let before: Element | null = null;
  const hide = () => {
    view.change({ open: false });
    if (before instanceof HTMLElement && before.isConnected) before.focus();
    before = null;
  };
  const toggle = () => {
    if (view.snapshot().open) hide();
    else {
      before = document.activeElement;
      view.change({ open: true });
    }
  };

  let community: string | undefined;
  const follow = async () => {
    const next = communityOrigin();
    if (next === community) return;
    community = next;
    reset();
    const on = await isOn();
    if (community === next) server.set({ on });
  };
  ctx.effect(() => ctx.communityReader.subscribe(() => void follow()));
  void follow();

  // What one opens elsewhere in the app is there to be seen.
  let visit = ctx.navigation.snapshot().attempt.id;
  ctx.effect(() =>
    ctx.navigation.subscribe(() => {
      const next = ctx.navigation.snapshot().attempt.id;
      if (next === visit) return;
      visit = next;
      if (view.snapshot().place === "center") view.change({ place: "bottom" });
    }),
  );

  ctx.shortcuts.register({
    id: "toggle",
    title: "Show or hide the terminal",
    binding: TOGGLE,
    order: 10,
    allowInEditable: true,
    when: () => server.snapshot().on,
    run: toggle,
  });

  const Content = createDrawer(ctx.relay, ctx.navigation, hide);
  const useShown = () => {
    const { on } = useSyncExternalStore(server.subscribe, server.snapshot);
    const { open } = useSyncExternalStore(view.subscribe, view.snapshot);
    return { on, open: on && open };
  };
  function TerminalButton() {
    const { on, open } = useShown();
    if (!on) return null;
    return (
      <IconButton
        aria-label="Terminal"
        aria-expanded={open}
        title={`${open ? "Hide" : "Show"} terminal (${keys})`}
        icon={<TerminalIcon aria-hidden="true" size={16} />}
        onClick={toggle}
      />
    );
  }
  function TerminalDrawer() {
    return useShown().open ? <Content keys={keys} /> : null;
  }
  ctx.effect(() =>
    registerShellDrawer({ button: TerminalButton, drawer: TerminalDrawer }),
  );
};
