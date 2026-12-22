// Agent colours: the viewer's agents without a picture get different avatar
// colours until every tint is used (web/app/avatar-tone.ts). Each keeps its
// name's colour when no earlier agent in the list has it. An archived agent
// (a disabled one among them) is drawn grey, so it takes none.
import type { PluginModule } from "../../src/plugins/api";
import { assignAgentTones } from "../../web/app/avatar-tone";

export const inject = ["agents", "relay"];

export const apply: PluginModule["apply"] = (ctx) => {
  ctx.effect(() => {
    let archives = ctx.relay.snapshot().session?.archives;
    let stopArchives: (() => void) | undefined;
    const update = () => {
      const archived = new Set(archives?.snapshot().archived);
      assignAgentTones(
        ctx.agents
          .snapshot()
          .agents.filter((agent) => !archived.has(agent.pubkey))
          .map((agent) => agent.name),
      );
    };
    const follow = () => {
      stopArchives?.();
      archives = ctx.relay.snapshot().session?.archives;
      stopArchives = archives?.subscribe(update);
      update();
    };
    follow();
    const stopRelay = ctx.relay.subscribe(() => {
      if (ctx.relay.snapshot().session?.archives !== archives) follow();
    });
    const stopAgents = ctx.agents.subscribe(update);
    return () => {
      stopArchives?.();
      stopRelay();
      stopAgents();
      assignAgentTones([]);
    };
  });
};
