/** Settings → Appearance: which set of tints this device paints with. */
import { PreferenceRow } from "../../src/shared/design-system/ui/PreferenceRow";
import { Select } from "../../src/shared/design-system/ui/Select";
import { setTintPalette, TINT_PALETTES, useTintPalette } from "./tint-palette";

const LABELS = { pastel: "Pastel", vivid: "Vivid" } as const;

export function TintPaletteRow() {
  const palette = useTintPalette();
  return (
    <PreferenceRow
      title="Color palette"
      trailing={
        <Select
          variant="compact"
          label="Color palette"
          value={palette}
          groups={[
            {
              label: "Color palette",
              options: TINT_PALETTES.map((value) => ({
                value,
                label: LABELS[value],
              })),
            },
          ]}
          onValueChange={(value) => {
            if (value === "pastel" || value === "vivid") setTintPalette(value);
          }}
        />
      }
    />
  );
}
