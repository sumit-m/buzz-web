// How the drawer is shown. Its height and the trace are kept on this device;
// what was typed and answered never is.
import { createStore } from "../shared/store";

export type View = {
  open: boolean;
  place: "bottom" | "center";
  height: number;
  /** Whether each command says what was signed for it. */
  trace: boolean;
};

const KEY = "buzz-web.terminal";
export const MIN_HEIGHT = 160;

function kept(): Partial<View> {
  try {
    const { height, trace } = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      ...(height >= MIN_HEIGHT ? { height } : {}),
      ...(typeof trace === "boolean" ? { trace } : {}),
    };
  } catch {
    return {};
  }
}

const store = createStore<View>({
  open: false,
  place: "bottom",
  height: 340,
  trace: true,
  ...kept(),
});

export const view = {
  ...store,
  change(fields: Partial<View>) {
    store.change(fields);
    const { height, trace } = store.snapshot();
    try {
      localStorage.setItem(KEY, JSON.stringify({ height, trace }));
    } catch {}
  },
};
