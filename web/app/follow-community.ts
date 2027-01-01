import type {
  RelayData,
  RelaySnapshot,
} from "../../src/features/relay/service";

/** Follows the community that is open: told when that is another one, and of
 * each connection to it, whose end calls what `connected` returned. */
export function followCommunity(
  relay: RelayData,
  {
    opened,
    connected,
  }: {
    opened(community: string | undefined): void;
    connected(
      connection: RelaySnapshot,
      community: string,
    ): (() => void) | undefined;
  },
) {
  let community: string | undefined;
  let current = "";
  let end: (() => void) | undefined;
  const follow = () => {
    const connection = relay.snapshot();
    const open = relay.selected?.();
    if (open !== community) {
      community = open;
      opened(open);
    }
    const ready = open && connection.status === "ready" && connection.scope;
    const next = ready ? `${connection.generation}:${connection.scope}` : "";
    if (next === current) return;
    current = next;
    end?.();
    end = undefined;
    if (ready) end = connected(connection, open);
  };
  const stop = relay.subscribe(follow);
  follow();
  return () => {
    stop();
    end?.();
  };
}
