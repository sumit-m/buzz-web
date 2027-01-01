import {
  CodexLogoIcon,
  DeepSeekLogoIcon,
  GrokLogoIcon,
  ZaiLogoIcon,
  type DefinedIcon,
} from "../../../src/shared/design-system/icons";
import type { ListedAgent } from "../agent-directory";
import styles from "./Card.module.css";

/** An icon, or a picture of Card.module.css by its name. */
type Logo = DefinedIcon | "claude" | "kimi";

const HARNESSES: Readonly<Record<string, Logo>> = {
  claude: "claude",
  codex: CodexLogoIcon,
  "gpt-image": CodexLogoIcon,
  grok: GrokLogoIcon,
  imagine: GrokLogoIcon,
};
/** A harness that runs anyone's models shows whose it is. */
const MODELS: readonly (readonly [RegExp, Logo])[] = [
  [/claude/i, "claude"],
  [/deepseek/i, DeepSeekLogoIcon],
  [/glm/i, ZaiLogoIcon],
  [/gpt/i, CodexLogoIcon],
  [/grok/i, GrokLogoIcon],
  [/kimi/i, "kimi"],
];

/** The logo of what an agent runs on, large and faint in its card's corner. */
export function AgentLogo({ agent }: { agent: ListedAgent }) {
  const { harness = "", model = "" } = agent;
  const Logo =
    HARNESSES[harness] ?? MODELS.find(([name]) => name.test(model))?.[1];
  if (!Logo) return null;
  return typeof Logo === "string" ? (
    <span className={styles.logo} data-logo={Logo} aria-hidden="true" />
  ) : (
    <span className={styles.logo} aria-hidden="true">
      <Logo />
    </span>
  );
}

/** What these harnesses are called at the end of an agent's line, which their
 * logo says already. */
const NAMED = new Map([
  ["claude", "Claude"],
  ["codex", "Codex"],
  ["grok", "Grok"],
]);

/** "Opus 5.6 · High" of "Opus 5.6 · High · Claude". */
export function aboutBesideLogo({ about, harness = "" }: ListedAgent) {
  const ending = ` · ${NAMED.get(harness)}`;
  return about.endsWith(ending) ? about.slice(0, -ending.length) : about;
}
