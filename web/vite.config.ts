// Static build of the Buzz web client: upstream's app and Vite config, with
// upstream's browser-host broker running in a shared worker instead of the
// Vite dev server. Upstream files are not edited; this config wraps them.
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/postcss";
import type { Plugin as PostcssPlugin } from "postcss";
import {
  defineConfig,
  mergeConfig,
  type ConfigEnv,
  type Plugin,
  type UserConfig,
} from "vite";
import upstream from "../vite.config.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const shim = (name: string) => at(`./broker/shims/${name}`);

/** Node built-ins the browser-host modules import, and their browser stand-ins. */
const NODE_SHIMS: Record<string, string> = {
  "node:async_hooks": shim("node-async-hooks.ts"),
  "node:child_process": shim("node-misc.ts"),
  "node:crypto": shim("node-crypto.ts"),
  "node:diagnostics_channel": shim("node-diagnostics-channel.ts"),
  "node:fs": shim("node-fs.ts"),
  "node:fs/promises": shim("node-fs-promises.ts"),
  "node:http": shim("node-misc.ts"),
  "node:os": shim("node-misc.ts"),
  "node:path": shim("node-misc.ts"),
  "node:sqlite": shim("node-misc.ts"),
  "node:stream": shim("node-stream.ts"),
  "node:stream/promises": shim("node-stream-promises.ts"),
  "node:timers/promises": shim("node-misc.ts"),
  undici: shim("undici.ts"),
};

/** browser-host modules that cannot run in a browser, by their replacement. */
const REPLACEMENTS: Record<string, string> = {
  "./project-git.mjs": at("./broker/replacements/project-git.ts"),
  "./verify-signatures.mjs": at("./broker/replacements/verify-signatures.ts"),
};

function brokerModules(): Plugin {
  const browserHost = at("../browser-host/");
  return {
    name: "buzz-web-broker-modules",
    enforce: "pre",
    resolveId(source, importer) {
      if (importer?.startsWith(browserHost) && REPLACEMENTS[source])
        return REPLACEMENTS[source];
      return NODE_SHIMS[source] ?? null;
    },
  };
}

/**
 * Upstream app imports we answer with our own module, by importer: where
 * upstream has no extension point for what our plugins need. Each stand-in
 * re-exports the upstream module and adds only its one change.
 */
const APP_HOOKS: Record<string, Record<string, string>> = {
  // Our plugins (plugins/) join upstream's bundled list.
  [at("../src/app/services.ts")]: { "../bundled": at("./app/bundled.ts") },
  // Plugins can add tags to an outgoing chat message; a new message also
  // carries its link preview snapshots (plugins/link-previews).
  [at("../src/features/relay/messages.ts")]: {
    "../messages/message-tokens": at("./app/message-tokens.ts"),
    "./attachments": at("./app/message-attachments.ts"),
  },
  // Channel messages are cached in the tab's memory, not on disk.
  [at("../src/features/relay/service.ts")]: {
    "./persistence": at("./app/persistence.ts"),
  },
  // Sent messages stay on disk only until the relay has them.
  [at("../src/features/relay/outbox.ts")]: {
    "./outbox-storage": at("./app/outbox-storage.ts"),
  },
  // Agents lists hosted agents (plugins/server-agents) with no native store.
  [at("../src/features/agents/service.ts")]: {
    "./native": at("./app/agents-native.ts"),
    // A community's NIP-11 document, which tells whether it syncs teams, is
    // read with the browser's fetch rather than the desktop app's.
    "../relay/native": at("./app/relay-native.ts"),
  },
  // Agents shows the server's agents, and nothing to import or to buy.
  [at("../src/bundled/agents/index.tsx")]: {
    "./AgentsPage": at("./app/agents-page/AgentsPage.tsx"),
  },
  // A repository opens in the Files page's repository view (0.X's).
  [at("../src/bundled/repos/index.tsx")]: {
    "./RepoPage": at("./app/repo-page.tsx"),
  },
  // Link previews' README says how the web client reads pages.
  [at("../src/app/Settings.tsx")]: {
    "../bundled/readmes": at("./app/readmes.ts"),
  },
  // A page of ours can ask before it is left with unsaved work.
  [at("../src/features/navigation/service.ts")]: {
    "./controller": at("./app/departure.ts"),
  },
  // The fold notes the link preview snapshots a message carries
  // (plugins/link-previews).
  [at("../src/features/relay/fold.ts")]: {
    "./plugin-request": at("./app/fold-hooks.ts"),
  },
  [at("../src/bundled/workflows/useWorkflowAgentMentions.ts")]: {
    "../../features/relay/native": at("./app/relay-native.ts"),
    "../../features/identity/service": at("./app/workflow-identity.ts"),
  },
};

function appHooks(): Plugin {
  const used = new Set<string>();
  return {
    name: "buzz-web-app-hooks",
    enforce: "pre",
    resolveId(source, importer) {
      const file = importer?.split("?")[0];
      const target = file ? APP_HOOKS[file]?.[source] : undefined;
      if (!target) return null;
      used.add(`${file} ${source}`);
      return target;
    },
    buildEnd(error) {
      if (error) return;
      for (const [file, imports] of Object.entries(APP_HOOKS))
        for (const source of Object.keys(imports))
          if (!used.has(`${file} ${source}`))
            throw new Error(
              `${file} no longer imports ${source}; update APP_HOOKS in web/vite.config.ts`,
            );
    },
  };
}

/**
 * Hover and pointer queries ask about any input device, not the primary one.
 * A touchscreen PC with a mouse reports a coarse primary pointer without
 * hover, which would show every hover-revealed control (message action bars,
 * sidebar row menus) all the time. 0.X met the same hosts in
 * desktop/src/shared/styles/globals.css. Coarse-pointer queries are left alone.
 */
const PRIMARY_POINTER =
  /\((\s*)(hover|pointer)(\s*:\s*)(hover|none|fine)(\s*)\)/g;
const anyPointer = (text: string) =>
  text.replace(PRIMARY_POINTER, "($1any-$2$3$4$5)");

const anyPointerCss: PostcssPlugin = {
  postcssPlugin: "buzz-web-any-pointer",
  // After every other plugin: Tailwind can rebuild a sheet's rules.
  OnceExit(root) {
    root.walkAtRules("media", (rule) => {
      rule.params = anyPointer(rule.params);
    });
  },
};

function anyPointerScripts(): Plugin {
  return {
    name: "buzz-web-any-pointer",
    renderChunk(code) {
      const next = anyPointer(code);
      return next === code ? null : { code: next, map: null };
    },
  };
}

/** index.html boots the web host, which loads the app once the key is unlocked,
 * paints the loading screen in our colours (web/app/launch.css) and shows the
 * bee glyph as the tab icon (web/app/favicon.svg). */
function webEntry(): Plugin {
  return {
    name: "buzz-web-entry",
    transformIndexHtml: {
      order: "pre",
      handler(html, context) {
        if (!context.filename.endsWith("/index.html")) return html;
        const app = '<script type="module" src="/src/main.tsx"></script>';
        const startup = '<link rel="stylesheet" href="/src/app/startup.css" />';
        const icons = [
          '<link rel="icon" href="/favicon.ico" sizes="any" />',
          '<link rel="icon" type="image/png" href="/favicon.png" sizes="32x32" />',
        ];
        if (
          !html.includes(app) ||
          !html.includes(startup) ||
          !icons.every((icon) => html.includes(icon))
        )
          throw new Error(
            "index.html no longer loads /src/main.tsx, startup.css and the favicons; update web/vite.config.ts",
          );
        return html
          .replace(
            startup,
            `${startup}\n    <link rel="stylesheet" href="/web/app/launch.css" />`,
          )
          .replace(
            icons[0] as string,
            '<link rel="icon" type="image/svg+xml" href="/web/app/favicon.svg" />',
          )
          .replace(icons[1] as string, "")
          .replace(
            app,
            '<script type="module" src="/web/broker/client.ts"></script>',
          );
      },
    },
  };
}

export default defineConfig(async (env: ConfigEnv) => {
  const base = (await (upstream as (env: ConfigEnv) => Promise<UserConfig>)(
    env,
  )) as UserConfig;
  const plugins = [
    brokerModules(),
    appHooks(),
    webEntry(),
    anyPointerScripts(),
  ];
  return mergeConfig(base, {
    plugins,
    // Inline PostCSS replaces upstream's postcss.config.js, so Tailwind is
    // restated with the options that file passes for a production build.
    css: {
      postcss: {
        plugins: [
          tailwindcss({ optimize: env.mode === "production" }),
          anyPointerCss,
        ],
      },
    },
    worker: { format: "es", plugins: () => [brokerModules()] },
    define: {
      "import.meta.env.VITE_BUZZ_LIVE": JSON.stringify("1"),
      // The community to open is the relay this page came from.
      "import.meta.env.VITE_BUZZ_OPEN_RELAY":
        'globalThis.__BUZZ_WEB__?.relay ?? ""',
      global: "globalThis",
    },
    build: {
      outDir: process.env.BUZZ_WEB_OUT
        ? fileURLToPath(
            new URL(process.env.BUZZ_WEB_OUT, `file://${process.cwd()}/`),
          )
        : at("./dist"),
      emptyOutDir: true,
      target: "es2022",
      // BUZZ_WEB_MINIFY=0 keeps names readable in worker stack traces.
      minify: process.env.BUZZ_WEB_MINIFY !== "0",
    },
  } satisfies UserConfig);
});
