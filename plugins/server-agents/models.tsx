// What a server harness offers, asked live on the server each time (never
// kept), so a harness update with new models shows at once: the New agent
// dialog's Provider, Model, Effort and Mode rows, and the Runtime tab's.
import {
  type ComponentProps,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  Agent,
  AgentCreateProps,
  AgentType,
} from "../../src/features/agents/service";
import { CircleNotchIcon, CpuIcon } from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { PreferenceRow } from "../../src/shared/design-system/ui/PreferenceRow";
import { Select } from "../../src/shared/design-system/ui/Select";
import { SettingsGroup } from "../../src/shared/design-system/ui/SettingsGroup";
import { communityOrigin } from "../../web/app/community";
import {
  type Choice,
  type Harness,
  type Offer,
  listHarnesses,
  offer,
} from "./client";

export type ServerConfig = Readonly<{
  /** An agent already on the server (Settings → Server agents). */
  pubkey?: string;
  /** A new agent's harness, model, effort and mode. */
  harness?: string;
  model?: string;
  effort?: string;
  mode?: string;
}>;

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

/** A failed ask that says the login no longer works. */
const AUTH =
  /auth|login|log in|sign.?in|token|unauthori[sz]ed|forbidden|401|403|expired|credential/i;

type Shown = Harness["state"] | "expired";

const STATE_TEXT: Record<Exclude<Shown, "ready">, string> = {
  "needs-sign-in": "Needs sign-in",
  expired: "Sign-in expired",
  "not-installed": "Not installed",
};

/** The server's harnesses in `community`. */
function useHarnesses(community = communityOrigin()) {
  const [state, setState] = useState<{
    harnesses?: readonly Harness[];
    error?: string;
  }>({});
  useEffect(() => {
    const controller = new AbortController();
    listHarnesses(community, controller.signal).then(
      (harnesses) => setState({ harnesses }),
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ error: message(error) });
      },
    );
    return () => controller.abort();
  }, [community]);
  return state;
}

/** A harness that offers no models (mage, imagine, gpt-image) shows its one
 * model as Default. */
function DefaultModel() {
  return (
    <Select
      label="Model"
      variant="preference"
      align="end"
      value="default"
      groups={[
        { label: "", options: [{ value: "default", label: "Default" }] },
      ]}
      onValueChange={() => {}}
    />
  );
}

/** What `harness` offers, and with `model` that model's effort levels; none
 * asked while `skip`. */
export function useOffer(
  community: string,
  harness: string | undefined,
  model: string | undefined,
  skip = false,
) {
  const [state, setState] = useState<{
    offer?: Offer;
    error?: string;
    key?: string;
  }>({});
  const [asks, setAsks] = useState(0);
  const key = `${harness}\n${model ?? ""}\n${asks}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` holds them.
  useEffect(() => {
    if (!harness || skip) return;
    const controller = new AbortController();
    setState({});
    offer(community, harness, model, controller.signal).then(
      (found) => setState({ offer: found, key }),
      (error: unknown) => {
        if (!controller.signal.aborted)
          setState({ error: message(error), key });
      },
    );
    return () => controller.abort();
  }, [community, key, skip]);
  const settled = state.key === key;
  return {
    ...(settled ? state : {}),
    expired: settled && !!state.error && AUTH.test(state.error),
    retry: () => setAsks((count) => count + 1),
  };
}

const options = (choices: readonly Choice[]) =>
  choices.map((choice) => ({
    value: choice.value,
    label: choice.name,
    ...(choice.description ? { description: choice.description } : {}),
  }));

/** One choice among `choices`; one the harness no longer offers stays shown,
 * as "X is no longer available". */
function ChoiceSelect({
  label,
  value,
  choices,
  disabled,
  onChange,
}: {
  label: string;
  value: string | undefined;
  choices: readonly Choice[];
  disabled?: boolean | undefined;
  onChange(value: string): void;
}) {
  const shown = options(choices);
  const gone = !!value && !choices.some((choice) => choice.value === value);
  if (gone && value)
    shown.push({
      value,
      label: `${value} is no longer available`,
    });
  return (
    <Select
      label={label}
      variant="preference"
      align="end"
      value={value ?? ""}
      disabled={!!disabled}
      groups={[{ label: "", options: shown }]}
      onValueChange={onChange}
    />
  );
}

function Spinner({ title }: { title: string }) {
  return (
    <PreferenceRow
      icon={
        <CircleNotchIcon
          size={20}
          className="motion-safe:animate-spin"
          aria-hidden="true"
        />
      }
      title={title}
    />
  );
}

function SignInRow({
  id,
  state,
}: {
  id: string;
  state: Exclude<Shown, "ready">;
}) {
  return (
    <PreferenceRow
      title={STATE_TEXT[state]}
      subtitle={
        <>
          On the server: <code>buzz-server sign-in {id}</code>
        </>
      }
    />
  );
}

/** Server agent's rows in New agent: Harness, then Provider (the server's
 * harnesses), then what the provider offers: Model, Effort and Mode. */
export function ProviderConfiguration({
  config,
  onChange,
  harnessControl,
  rowsOnly,
  onReadyChange,
  disabled,
}: ComponentProps<
  NonNullable<AgentType<ServerConfig>["CreateConfiguration"]>
>) {
  const { harnesses, error } = useHarnesses();
  const [expired, setExpired] = useState<ReadonlySet<string>>(new Set());
  const effortPicked = useRef(false);
  const harness =
    harnesses?.find((item) => item.id === config.harness) ??
    harnesses?.find((item) => item.state === "ready") ??
    harnesses?.[0];
  const shownState = (item: Harness): Shown =>
    item.state === "ready" && expired.has(item.id) ? "expired" : item.state;
  const ready = harness?.state === "ready";
  const asksModels = ready && harness.models;
  // Two asks: the harness's models and modes, then the model's effort.
  const first = useOffer(
    communityOrigin(),
    harness?.id,
    undefined,
    !asksModels,
  );
  const model = config.harness === harness?.id ? config.model : undefined;
  const second = useOffer(
    communityOrigin(),
    harness?.id,
    model,
    !asksModels || !first.offer || !model,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: per answer.
  useEffect(() => {
    if (!harness || first.expired === expired.has(harness.id)) return;
    const next = new Set(expired);
    if (first.expired) next.add(harness.id);
    else next.delete(harness.id);
    setExpired(next);
  }, [first.expired, harness?.id]);
  // The harness the dialog shows is the config's; a new one's model and
  // mode are suggested once its offer arrives, its effort once the model's
  // (again for each model, until the owner picks one).
  // biome-ignore lint/correctness/useExhaustiveDependencies: per harness.
  useEffect(() => {
    if (harness && config.harness !== harness.id)
      onChange({ harness: harness.id }, { suggested: true });
  }, [harness?.id]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: per offer.
  useEffect(() => {
    const found = first.offer;
    if (!found || !harness || config.model) return;
    const pick =
      found.models.find((choice) => choice.value === found.current)?.value ??
      found.models[0]?.value;
    onChange(
      {
        harness: harness.id,
        ...(pick ? { model: pick } : {}),
        ...(found.preferredMode ? { mode: found.preferredMode } : {}),
      },
      { suggested: true },
    );
  }, [first.offer]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: per model.
  useEffect(() => {
    const found = second.offer;
    if (!found) return;
    const keep =
      effortPicked.current &&
      found.efforts.some((choice) => choice.value === config.effort);
    if (keep) return;
    const { effort: _, ...rest } = config;
    const offered = (value: string) =>
      found.efforts.find((choice) => choice.value.toLowerCase() === value)
        ?.value ?? null;
    const pick = found.preferredEffort ?? offered("high") ?? offered("default");
    onChange(pick ? { ...rest, effort: pick } : rest, { suggested: true });
  }, [second.offer]);
  // A model's effort levels must have arrived (an empty list counts), or
  // the agent would be made before its effort is suggested.
  const creatable =
    ready &&
    !first.expired &&
    (!harness.models ||
      (!!first.offer && !!config.model && !!second.offer && !second.error));
  useLayoutEffect(() => onReadyChange?.(creatable), [creatable, onReadyChange]);
  const providers = harnesses?.length ? (
    <Select
      label="Provider"
      variant="preference"
      align="end"
      value={harness?.id ?? ""}
      disabled={disabled}
      groups={[
        {
          label: "",
          options: harnesses.map((item) => {
            const state = shownState(item);
            return {
              value: item.id,
              label: item.title,
              description:
                state === "ready"
                  ? "available"
                  : STATE_TEXT[state].toLowerCase(),
            };
          }),
        },
      ]}
      onValueChange={(id) => onChange({ harness: id })}
    />
  ) : null;
  const rows = (
    <>
      {harnessControl}
      {error ? (
        <PreferenceRow title="Provider" subtitle={error} />
      ) : !harnesses ? (
        <Spinner title="Reading the server…" />
      ) : !harness ? (
        <PreferenceRow
          title="Provider"
          subtitle="This server runs no harnesses yet."
        />
      ) : (
        <>
          {providers}
          {shownState(harness) !== "ready" ? (
            <SignInRow
              id={harness.id}
              state={shownState(harness) as Exclude<Shown, "ready">}
            />
          ) : !harness.models ? (
            <DefaultModel />
          ) : first.error ? (
            <PreferenceRow
              title="Couldn't ask the harness"
              subtitle={first.error}
              trailing={
                <Button size="sm" onClick={first.retry}>
                  Retry
                </Button>
              }
            />
          ) : !first.offer ? (
            <Spinner title="Fetching models…" />
          ) : (
            <>
              <ChoiceSelect
                label="Model"
                value={config.model}
                choices={first.offer.models}
                disabled={disabled}
                onChange={(next) =>
                  onChange({ ...config, harness: harness.id, model: next })
                }
              />
              {second.offer?.efforts.length ? (
                <ChoiceSelect
                  label="Effort"
                  value={config.effort}
                  choices={second.offer.efforts}
                  disabled={disabled}
                  onChange={(effort) => {
                    effortPicked.current = true;
                    onChange({ ...config, effort });
                  }}
                />
              ) : config.model && !second.offer && !second.error ? (
                <Spinner title="Fetching effort levels…" />
              ) : null}
              {first.offer.modes.length > 0 && (
                <ChoiceSelect
                  label="Mode"
                  value={config.mode}
                  choices={first.offer.modes}
                  disabled={disabled}
                  onChange={(mode) => onChange({ ...config, mode })}
                />
              )}
            </>
          )}
        </>
      )}
    </>
  );
  return rowsOnly ? rows : <SettingsGroup>{rows}</SettingsGroup>;
}

/** A short name for a model: `sonnet`, `kimi-k2` for `opencode-go/kimi-k2`. */
export function nameFor(
  model: string | undefined,
  harness: string | undefined,
) {
  const tail = model?.split("/").pop()?.trim().toLowerCase();
  return tail && tail !== "default" && tail.length <= 24
    ? tail
    : (harness ?? "agent");
}

/** The name follows the model (or the harness) until one is typed. */
export function ProviderCreate({
  config,
  onSuggestName,
}: AgentCreateProps<ServerConfig>) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new model.
  useEffect(() => {
    if (config.pubkey || !config.harness) return;
    onSuggestName?.(nameFor(config.model, config.harness));
  }, [config.harness, config.model]);
  return null;
}

/** The Runtime tab's Model, Effort and Mode, asked of the harness live. */
export function ModelRows({
  agent,
  harness,
  model,
  mode,
  effort,
  saveModel,
  saveMode,
  saveEffort,
  pending,
}: {
  agent: Agent;
  harness: string;
  model: string | undefined;
  mode: string | undefined;
  effort: string | undefined;
  saveModel(model: string): void;
  saveMode(mode: string): void;
  saveEffort(effort: string): void;
  pending: boolean;
}) {
  const listed = useHarnesses(agent.relay);
  const offers = listed.harnesses?.find((item) => item.id === harness)?.models;
  const asked = useOffer(
    agent.relay,
    harness,
    model,
    !listed.error && offers !== true,
  );
  if (listed.harnesses && offers !== true) return <DefaultModel />;
  if (asked.error)
    return (
      <PreferenceRow
        icon={<CpuIcon size={20} aria-hidden="true" />}
        title={asked.expired ? "Sign-in expired" : "Model"}
        subtitle={
          asked.expired ? (
            <>
              On the server: <code>buzz-server sign-in {harness}</code>
            </>
          ) : (
            asked.error
          )
        }
        trailing={
          <Button size="sm" onClick={asked.retry}>
            Retry
          </Button>
        }
      />
    );
  if (!asked.offer) return <Spinner title="Fetching models…" />;
  const efforts = asked.offer.efforts.filter((c) => c.value !== "default");
  return (
    <>
      {asked.offer.models.length > 0 && (
        <ChoiceSelect
          label="Model"
          value={model}
          choices={asked.offer.models}
          disabled={pending}
          onChange={saveModel}
        />
      )}
      {efforts.length > 0 && (
        <Select
          label="Effort"
          variant="preference"
          align="end"
          value={effort ?? ""}
          disabled={pending}
          groups={[
            {
              label: "",
              options: [{ value: "", label: "Default" }, ...options(efforts)],
            },
          ]}
          onValueChange={saveEffort}
        />
      )}
      {asked.offer.modes.length > 0 && (
        <ChoiceSelect
          label="Mode"
          value={mode}
          choices={asked.offer.modes}
          disabled={pending}
          onChange={saveMode}
        />
      )}
    </>
  );
}
