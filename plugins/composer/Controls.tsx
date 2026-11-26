/**
 * The row of menus an agent's panel declares: mode toggle, value controls,
 * preset, asset menus, attached-image references and the save-to-repository
 * pick. Shows values only; the agent maps them to its own CLI. Ported from
 * 0.X's `ComposerHarnessPanel.tsx`.
 */
import { type ReactNode, useState } from "react";
import {
  CheckIcon,
  ClockIcon,
  GitBranchIcon,
  HexagonIcon,
  ImageIcon,
  MinusIcon,
  PaletteIcon,
  PlusIcon,
  SparklesIcon,
  SpeakerHighIcon,
  SquaresFourIcon,
  TimerIcon,
  UsersPlusIcon,
  VideoCameraIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import { AssetRow } from "./Assets";
import type { DraftMedia } from "./drafts";
import { assetControls, assetGroups } from "./handles";
import {
  activePreset,
  applyPreset,
  type ComposerControl,
  type ComposerPanelState,
  type ComposerSpec,
  controlShown,
  imageRules,
  optionsFor,
  pickValue,
  presetControl,
  presetOptions,
  repoControl,
  resolvePanel,
  scaledSize,
  setMode,
  setRepo,
  valueControls,
} from "./state";
import styles from "./Panel.module.css";

type Icon = typeof SparklesIcon;
/** The agents name 0.X's Lucide icons; these are the nearest the design
 * system's gateway offers. */
const ICONS: Record<string, Icon> = {
  sparkles: SparklesIcon,
  wand: PaletteIcon,
  "git-branch": GitBranchIcon,
  photo: ImageIcon,
  "user-plus": UsersPlusIcon,
  shapes: HexagonIcon,
  layers: SquaresFourIcon,
  "image-play": VideoCameraIcon,
  speech: SpeakerHighIcon,
  clock: ClockIcon,
  "clock-plus": TimerIcon,
};
const iconFor = (name: string | undefined, fallback: Icon) =>
  (name && ICONS[name]) || fallback;

export type Repository = Readonly<{
  owner: string;
  dtag: string;
  name: string;
}>;

/** `16:9` as a shape to draw, for an option with no pixel size. */
function ratioOf(value: string): [number, number] | undefined {
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value);
  return match ? [Number(match[1]), Number(match[2])] : undefined;
}

function Shape({
  size,
  max,
}: {
  size?: [number, number] | undefined;
  max: number;
}) {
  if (!size)
    return (
      <span
        className={`${styles.shape} ${styles.dashed}`}
        style={{ width: max * 0.7, height: max * 0.7 }}
      />
    );
  const scale = max / Math.max(size[0], size[1]);
  return (
    <span
      className={styles.shape}
      style={{
        width: Math.round(size[0] * scale),
        height: Math.round(size[1] * scale),
      }}
    />
  );
}

function Menu({
  children,
  heading,
  label,
  open,
  onOpenChange,
  trigger,
  testId,
}: {
  children: ReactNode;
  heading?: ReactNode;
  label: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  trigger: ReactNode;
  testId: string;
}) {
  return (
    <PopoverRoot open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="outline-subtle"
            size="sm"
            aria-label={label}
            data-testid={testId}
          >
            {trigger}
          </Button>
        }
      />
      <PopoverPopup side="top" align="start" sideOffset={6}>
        <p className={`text-caption ${styles.heading}`}>{heading ?? label}</p>
        {children}
      </PopoverPopup>
    </PopoverRoot>
  );
}

function ListRows({
  hintBelow = false,
  options,
  selected,
  onPick,
}: {
  hintBelow?: boolean;
  options: readonly { value: string; label: string; hint?: string }[];
  selected: string | null;
  onPick(value: string | null): void;
}) {
  const check = (value: string) =>
    selected === value ? <CheckIcon size={14} aria-hidden="true" /> : null;
  return (
    <div className={styles.list}>
      {options.map((option) => (
        <button
          className={styles.listRow}
          aria-pressed={selected === option.value}
          key={option.value || "none"}
          onClick={() => onPick(option.value || null)}
          type="button"
        >
          {hintBelow ? (
            <span className={styles.stack}>
              <span className="text-body">{option.label}</span>
              {option.hint ? (
                <span className={`text-caption ${styles.subtle}`}>
                  {option.hint}
                </span>
              ) : null}
            </span>
          ) : (
            <span className="text-body">{option.label}</span>
          )}
          <span className={`text-caption ${styles.subtle}`}>
            {hintBelow
              ? check(option.value)
              : (option.hint ?? check(option.value))}
          </span>
        </button>
      ))}
    </div>
  );
}

function Stepper({
  max,
  min,
  onChange,
  unit,
  value,
}: {
  max: number;
  min: number;
  onChange(value: number): void;
  unit?: string | undefined;
  value: number;
}) {
  const set = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next));
    if (clamped !== value) onChange(clamped);
  };
  return (
    <div className={styles.stepper}>
      <Button
        shape="icon"
        variant="outline-subtle"
        size="sm"
        aria-label="Fewer"
        disabled={value <= min}
        onClick={() => set(value - 1)}
      >
        <MinusIcon size={14} aria-hidden="true" />
      </Button>
      <output aria-live="polite" className={`text-body ${styles.stepValue}`}>
        {value}
      </output>
      <Button
        shape="icon"
        variant="outline-subtle"
        size="sm"
        aria-label="More"
        disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        <PlusIcon size={14} aria-hidden="true" />
      </Button>
      {unit ? (
        <span className={`text-body ${styles.subtle}`}>{unit.trim()}</span>
      ) : null}
    </div>
  );
}

export function ModeToggle({
  onChange,
  spec,
  state,
}: {
  onChange(state: ComposerPanelState): void;
  spec: ComposerSpec;
  state: ComposerPanelState;
}) {
  if (spec.modes.length < 2) return null;
  return (
    <fieldset className={styles.modes} data-testid="composer-panel-mode">
      <legend className="sr-only">Mode</legend>
      {spec.modes.map((mode) => (
        <button
          aria-pressed={state.mode === mode.id}
          className={`text-body ${styles.mode}`}
          key={mode.id}
          onClick={() => onChange(setMode(state, mode.id))}
          type="button"
        >
          {mode.label}
        </button>
      ))}
    </fieldset>
  );
}

export function PanelControls({
  media,
  onChange,
  onInsert,
  onMenuOpen,
  repositories,
  spec,
  state,
}: {
  media: DraftMedia;
  onChange(state: ComposerPanelState): void;
  /** Puts text (an `@handle` or `@imageN`) into the prompt. */
  onInsert(text: string): void;
  /** A menu opened: read the agent's panel again. */
  onMenuOpen(): void;
  repositories: readonly Repository[];
  spec: ComposerSpec;
  state: ComposerPanelState;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [assetTab, setAssetTab] = useState<Record<string, string>>({});
  const [folder, setFolder] = useState<Record<string, string>>({});
  const toggle = (id: string) => (open: boolean) => {
    if (open) onMenuOpen();
    setOpenId(open ? id : null);
  };
  const close = (next: ComposerPanelState) => {
    onChange(next);
    setOpenId(null);
  };
  const resolved = resolvePanel(state, spec);
  const pick = (control: ComposerControl, value: string) =>
    close(pickValue(state, spec, control.id, value));

  const valueControl = (control: ComposerControl) => {
    const current = resolved.options[control.id] ?? null;
    const value = resolved.values[control.id] ?? "";
    const options = optionsFor(
      control,
      state.mode,
      resolved.values,
      state.images,
    );
    const ControlIcon = control.icon ? ICONS[control.icon] : undefined;
    const common = {
      label: control.label,
      open: openId === control.id,
      onOpenChange: toggle(control.id),
      testId: `composer-control-${control.id}`,
    };
    const iconLabel = (
      <>
        {ControlIcon ? <ControlIcon size={16} aria-hidden="true" /> : null}
        {current?.label ?? value}
      </>
    );
    if (control.kind === "shapes") {
      const shown = current ? scaledSize(current, resolved, spec) : null;
      return (
        <Menu
          key={control.id}
          {...common}
          trigger={
            <>
              <Shape max={14} size={current?.size ?? ratioOf(value)} />
              {current?.label ?? value}
            </>
          }
          heading={
            shown ? `${control.label} · ${shown[0]}×${shown[1]}` : control.label
          }
        >
          <div className={styles.shapes}>
            {options.map((option) => (
              <button
                aria-pressed={value === option.value}
                className={styles.shapeCell}
                key={option.value}
                onClick={() => pick(control, option.value)}
                type="button"
              >
                <Shape max={30} size={option.size ?? ratioOf(option.value)} />
                <span className="text-caption">{option.label}</span>
                {option.hint ? (
                  <span className={`text-caption ${styles.subtle}`}>
                    {option.hint}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </Menu>
      );
    }
    if (control.kind === "number")
      return (
        <Menu key={control.id} {...common} trigger={iconLabel}>
          <Stepper
            max={Number(options[options.length - 1]?.value ?? value)}
            min={Number(options[0]?.value ?? value)}
            onChange={(next) =>
              onChange(pickValue(state, spec, control.id, String(next)))
            }
            unit={control.unit}
            value={Number(value)}
          />
        </Menu>
      );
    if (control.kind === "segmented")
      return (
        <Menu key={control.id} {...common} trigger={current?.label ?? value}>
          <div className={styles.segments}>
            {options.map((option) => (
              <button
                aria-pressed={value === option.value}
                className={`text-body ${styles.segment}`}
                key={option.value}
                onClick={() => pick(control, option.value)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </Menu>
      );
    if (control.kind === "imagePick")
      return (
        <Menu
          key={control.id}
          {...common}
          heading={control.title ?? control.label}
          trigger={iconLabel}
        >
          <div className={styles.imageGrid}>
            {options.map((option) => {
              const image = media.images[Number(option.value) - 1];
              return (
                <button
                  aria-pressed={value === option.value}
                  className={styles.imageCell}
                  key={option.value}
                  onClick={() => pick(control, option.value)}
                  type="button"
                >
                  {image ? (
                    <img
                      alt=""
                      className={styles.imageThumb}
                      src={image.thumb}
                    />
                  ) : (
                    <span className={`${styles.imageThumb} ${styles.dashed}`} />
                  )}
                  <span className="text-caption">{option.label}</span>
                </button>
              );
            })}
          </div>
        </Menu>
      );
    return (
      <Menu key={control.id} {...common} trigger={iconLabel}>
        <ListRows
          hintBelow
          onPick={(picked) => (picked ? pick(control, picked) : undefined)}
          options={options}
          selected={value}
        />
      </Menu>
    );
  };

  const preset = presetControl(spec);
  const presets = presetOptions(spec, state.mode);
  const pickedPreset = activePreset(state, spec);
  const PresetIcon = iconFor(preset?.icon, PaletteIcon);
  const presetMenu =
    preset && presets.length > 0 ? (
      <Menu
        label={preset.label}
        open={openId === preset.id}
        onOpenChange={toggle(preset.id)}
        testId={`composer-control-${preset.id}`}
        trigger={
          <>
            <PresetIcon size={16} aria-hidden="true" />
            <span className={pickedPreset ? "" : styles.subtle}>
              {pickedPreset ?? preset.label}
            </span>
          </>
        }
      >
        <ListRows
          onPick={(picked) => close(applyPreset(state, spec, picked))}
          options={[
            { value: "", label: "None" },
            ...presets.map((option) => ({
              value: option.value,
              label: option.label,
              hint: Object.entries(option.sets ?? {})
                .map(([id, set]) => {
                  const control = spec.controls.find((c) => c.id === id);
                  return (
                    control?.options.find((o) => o.value === set)?.label ?? set
                  );
                })
                .join(" · "),
            })),
          ]}
          selected={pickedPreset ?? ""}
        />
      </Menu>
    ) : null;

  const assetMenus = assetControls(spec)
    .filter((control) => controlShown(control, resolved))
    .map((control) => {
      const AssetIcon = iconFor(control.icon, UsersPlusIcon);
      const groups = assetGroups(control);
      const tab = groups.includes(assetTab[control.id] ?? "")
        ? assetTab[control.id]
        : groups[0];
      const shown = tab
        ? control.options.filter((option) => option.group === tab)
        : control.options;
      return (
        <Menu
          key={control.id}
          label={control.label}
          open={openId === control.id}
          onOpenChange={toggle(control.id)}
          testId={`composer-control-${control.id}`}
          heading={
            groups.length > 0 ? (
              <span className={styles.tabs}>
                {groups.map((group) => (
                  <button
                    aria-pressed={group === tab}
                    className={`text-caption ${styles.segment}`}
                    key={group}
                    onClick={() =>
                      setAssetTab((tabs) => ({ ...tabs, [control.id]: group }))
                    }
                    type="button"
                  >
                    {group}
                  </button>
                ))}
              </span>
            ) : (
              (control.title ?? control.label)
            )
          }
          trigger={
            <>
              <AssetIcon size={16} aria-hidden="true" />
              {control.label}
            </>
          }
        >
          {control.options.length === 0 ? (
            <p className={`text-body ${styles.subtle}`}>None found</p>
          ) : (
            <div className={styles.assets}>
              {shown.map((option) => (
                <button
                  className={styles.listRow}
                  key={option.value}
                  onClick={() => {
                    onInsert(`@${option.value}`);
                    setOpenId(null);
                  }}
                  type="button"
                >
                  <AssetRow large option={option} />
                </button>
              ))}
            </div>
          )}
        </Menu>
      );
    });

  const imageRefs =
    imageRules(state, spec).refs && media.images.length > 0 ? (
      <Menu
        label="Image"
        heading="Refer to an attached image"
        open={openId === "@images"}
        onOpenChange={toggle("@images")}
        testId="composer-control-images"
        trigger={
          <>
            <ImageIcon size={16} aria-hidden="true" />
            Image
          </>
        }
      >
        <div className={styles.imageGrid}>
          {media.images.map((image, at) => (
            <button
              className={styles.imageCell}
              key={image.id}
              onClick={() => {
                onInsert(`@image${at + 1}`);
                setOpenId(null);
              }}
              type="button"
            >
              <img alt="" className={styles.imageThumb} src={image.thumb} />
              <span className="text-caption">@image{at + 1}</span>
            </button>
          ))}
        </div>
      </Menu>
    ) : null;

  const repo = repoControl(spec);
  const RepoIcon = iconFor(repo?.icon, GitBranchIcon);
  const repoLabel = (() => {
    if (!state.repo) return repo?.label ?? "";
    const at = state.repo.indexOf(":");
    const qualified = state.repo.slice(0, at);
    const dtag = qualified.slice(qualified.indexOf("/") + 1);
    const name = repositories.find((r) => r.dtag === dtag)?.name ?? dtag;
    return `${name}: ${state.repo.slice(at + 1) || "/"}`;
  })();
  const repoMenu =
    repo && (repositories.length > 0 || state.repo) ? (
      <span className={styles.repo}>
        <Menu
          label={repo.label}
          open={openId === repo.id}
          onOpenChange={toggle(repo.id)}
          testId={`composer-control-${repo.id}`}
          trigger={
            <>
              <RepoIcon size={16} aria-hidden="true" />
              <span className={state.repo ? "" : styles.subtle}>
                {repoLabel}
              </span>
            </>
          }
        >
          <div className={styles.list}>
            {repositories.map((repository) => {
              const id = `${repository.owner}/${repository.dtag}`;
              const value = folder[id] ?? repo.defaultFolder ?? "";
              return (
                <form
                  className={styles.repoRow}
                  key={id}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const path = value.trim().replace(/^\/+/, "");
                    close(
                      setRepo(
                        state,
                        `${id}:${path && !path.endsWith("/") ? `${path}/` : path}`,
                      ),
                    );
                  }}
                >
                  <span className="text-body">{repository.name}</span>
                  <input
                    aria-label={`Folder in ${repository.name}`}
                    className={`text-body ${styles.folder}`}
                    onChange={(event) =>
                      setFolder((all) => ({ ...all, [id]: event.target.value }))
                    }
                    placeholder="/"
                    value={value}
                  />
                  <Button type="submit" variant="subtle" size="sm">
                    Save here
                  </Button>
                </form>
              );
            })}
          </div>
        </Menu>
        {state.repo ? (
          <Button
            shape="icon"
            variant="ghost"
            size="sm"
            aria-label="Don't save to a repository"
            onClick={() => onChange(setRepo(state, null))}
          >
            <XIcon size={14} aria-hidden="true" />
          </Button>
        ) : null}
      </span>
    ) : null;

  return (
    <>
      {valueControls(spec)
        .filter((control) => controlShown(control, resolved))
        .map(valueControl)}
      {presetMenu}
      {assetMenus}
      {imageRefs}
      {repoMenu}
    </>
  );
}
