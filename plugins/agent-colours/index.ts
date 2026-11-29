// Agent colours: the viewer's agents without a picture get different avatar
// colours until all seven are used (web/app/avatar-tone.ts). Each keeps its
// name's colour when no earlier agent in the list has it.
import type { PluginModule } from "../../src/plugins/api";
import { assignAgentTones } from "../../web/app/avatar-tone";

export const inject = ["agents"];

export const apply: PluginModule["apply"] = (ctx) => {
  ctx.effect(() => {
    const update = () =>
      assignAgentTones(ctx.agents.snapshot().agents.map((agent) => agent.name));
    update();
    const stop = ctx.agents.subscribe(update);
    return () => {
      stop();
      assignAgentTones([]);
    };
  });
};
