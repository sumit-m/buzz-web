// Stands in for upstream's bundled plugin list where the app's services
// (src/app/services.ts) import it; see web/vite.config.ts. Upstream's plugins
// come first and unchanged, then ours from plugins/.
import { bundledPlugins as upstream } from "../../src/bundled/index";
import { webPlugins } from "../../plugins";
import "./theme.css";

export const bundledPlugins = [...upstream, ...webPlugins];
