/** The filters of a project's tasks, a row of menus below the page's header. */
import { type ReactNode, useRef } from "react";
import {
  CaretDownIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuCheckboxItem,
  MenuNote,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { usePage } from "./context";
import { BoxIcon, FilterIcon, TagIcon } from "./icons";
import { LabelChoices } from "./menus";
import {
  hasFilters,
  KIND_LABEL,
  KINDS,
  type Label,
  type Module,
  PRIORITIES,
  PRIORITY_LABEL,
} from "./model";
import { KindMark, LabelDot, PriorityMark } from "./parts";
import { clearFilters, setFilters, useView } from "./view";
import styles from "./Board.module.css";

/** One thing chosen in a menu, as its button shows it. */
type Chosen = Readonly<{ icon: ReactNode; text: string }>;

export function FilterRow({
  labels,
  modules,
}: {
  labels: readonly Label[];
  modules: readonly Module[];
}) {
  const { board } = usePage();
  const { filters } = useView();
  const { kinds, priorities } = filters;
  const module = board.modules.find(({ id }) => id === filters.module);
  return (
    <fieldset aria-label="Filters" className={styles.filters}>
      <span className={styles.filterMark}>
        <FilterIcon size={16} />
      </span>
      <Filter
        chosen={kinds.map((kind) => ({
          icon: <KindMark kind={kind} />,
          text: KIND_LABEL[kind],
        }))}
        name="Type"
        onClear={() => setFilters({ kinds: [] })}
      >
        {KINDS.map((each) => (
          <MenuCheckboxItem
            checked={kinds.includes(each)}
            key={each}
            onCheckedChange={() =>
              setFilters({
                kinds: KINDS.filter(
                  (other) => kinds.includes(other) !== (other === each),
                ),
              })
            }
          >
            <KindMark kind={each} /> {KIND_LABEL[each]}
          </MenuCheckboxItem>
        ))}
      </Filter>
      <Filter
        chosen={priorities.map((priority) => ({
          icon: <PriorityMark priority={priority} />,
          text: PRIORITY_LABEL[priority],
        }))}
        name="Priority"
        onClear={() => setFilters({ priorities: [] })}
      >
        {PRIORITIES.map((each) => (
          <MenuCheckboxItem
            checked={priorities.includes(each)}
            key={each}
            onCheckedChange={() =>
              setFilters({
                priorities: PRIORITIES.filter(
                  (other) => priorities.includes(other) !== (other === each),
                ),
              })
            }
          >
            <PriorityMark priority={each} /> {PRIORITY_LABEL[each]}
          </MenuCheckboxItem>
        ))}
      </Filter>
      <Filter
        chosen={filters.labels.map((id) => {
          const label = labels.find((other) => other.id === id);
          return label
            ? { icon: <LabelDot color={label.color} />, text: label.name }
            : { icon: <TagIcon size={16} />, text: "Deleted label" };
        })}
        name="Labels"
        onClear={() => setFilters({ labels: [] })}
      >
        <LabelChoices
          labels={labels}
          onChange={(chosen) => setFilters({ labels: chosen })}
          value={filters.labels}
        />
      </Filter>
      <Filter
        chosen={
          filters.module === null
            ? []
            : [
                {
                  icon: <BoxIcon size={16} />,
                  text: module?.name ?? "Deleted module",
                },
              ]
        }
        name="Module"
        onClear={() => setFilters({ module: null })}
      >
        {modules.length === 0 ? (
          <MenuNote>No modules yet</MenuNote>
        ) : (
          <MenuRadioGroup
            onValueChange={(id: string) => setFilters({ module: id || null })}
            value={filters.module ?? ""}
          >
            <MenuRadioItem closeOnClick value="">
              Any
            </MenuRadioItem>
            {modules.map(({ id, name }) => (
              <MenuRadioItem closeOnClick key={id} value={id}>
                {name}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        )}
      </Filter>
      {hasFilters(filters) ? (
        <Button onClick={clearFilters} size="sm" variant="ghost">
          Clear all
        </Button>
      ) : null}
    </fieldset>
  );
}

function Filter({
  children,
  chosen,
  name,
  onClear,
}: {
  children: ReactNode;
  chosen: readonly Chosen[];
  name: string;
  onClear(): void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const active = chosen.length > 0;
  const clear = `Clear ${name.toLowerCase()} filter`;
  return (
    <span className={styles.filter}>
      <MenuRoot>
        <MenuTrigger
          aria-label={
            active
              ? `${name}: ${chosen.map(({ text }) => text).join(", ")}`
              : name
          }
          ref={trigger}
          render={
            <Button size="sm" variant="subtle">
              {active ? (
                <span className={styles.chosen}>
                  {chosen.map(({ icon, text }, at) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: two labels may share a name
                    <span key={at}>
                      {icon}
                      <span className={styles.truncate}>{text}</span>
                    </span>
                  ))}
                </span>
              ) : (
                name
              )}
              <CaretDownIcon size={16} aria-hidden="true" />
            </Button>
          }
        />
        <MenuPopup align="start" aria-label={name} size="compact">
          {children}
        </MenuPopup>
      </MenuRoot>
      {active ? (
        <IconButton
          aria-label={clear}
          icon={<XIcon size={16} aria-hidden="true" />}
          onClick={() => {
            onClear();
            trigger.current?.focus();
          }}
          size="sm"
          title={clear}
          variant="ghost"
        />
      ) : null}
    </span>
  );
}
