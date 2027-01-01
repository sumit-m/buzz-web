// Buttons a plugin puts in the account row at the bottom of the sidebar, after
// the avatar and name (AppShell divergence). They sit over the row's end, so
// its hover covers them; each is its own control, so the rest of the row
// still opens the account menu.
import type { ComponentType } from "react";
import { createStore } from "../../plugins/shared/store";

export type AccountTileProps = Readonly<{
  /** The shell's selected page key (`<pluginId>/<pageId>`, or "settings"). */
  selected: string;
}>;

type Button = ComponentType<AccountTileProps>;
const buttons = createStore<readonly (readonly [string, Button])[]>([]);

/** Adds a button; the returned function takes it away. */
export function registerAccountTile(id: string, component: Button) {
  const added = [id, component] as const;
  buttons.set([...buttons.snapshot().filter(([other]) => other !== id), added]);
  return () =>
    buttons.set(buttons.snapshot().filter((button) => button !== added));
}

export function AccountTileButtons({ selected }: AccountTileProps) {
  const current = buttons.use();
  if (!current.length) return null;
  return (
    <div className="shell-account-tiles">
      {current.map(([id, Button]) => (
        <Button key={id} selected={selected} />
      ))}
    </div>
  );
}
