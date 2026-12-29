import { colorRoles, colorScheme, type Palette, type ThemeOptions } from "@dimwitlabs/youdimwit";
import { hexFromArgb } from "@material/material-color-utilities";

import { cream, extras, inks, lifted, schemes } from "./theme";

/** The earlier Material You colours, which Ebenezer had before the kit. */
export const SPEC = "2021" satisfies ThemeOptions["spec"];

const WARNING = { warningContainer: ["#ffdf9e", "#5b4300"], onWarningContainer: ["#261a00", "#ffdf9e"] } satisfies Record<string, [string, string]>;

/** The roles Ebenezer picks by hand, for the kit's ThemeProvider; every other role is the kit's own from the seed. */
export function palette(hex: string): Record<string, [light: string, dark: string]> & Palette {
  const { light } = schemes(hex);
  const dark = colorScheme({ seed: hex, dark: true, spec: SPEC });
  const [ink, ink2] = inks(light);
  const off = hexFromArgb(cream(light));
  return {
    surfaceContainerLowest: [hexFromArgb(lifted(light, "surface-container-lowest")), dark.surfaceContainerLowest],
    surfaceContainerLow: [hexFromArgb(lifted(light, "surface-container-low")), dark.surfaceContainerLow],
    surfaceContainer: [hexFromArgb(lifted(light, "surface-container")), dark.surfaceContainer],
    surfaceContainerHigh: [hexFromArgb(lifted(light, "surface-container-high")), dark.surfaceContainerHigh],
    surfaceContainerHighest: [hexFromArgb(lifted(light, "surface-container-highest")), dark.surfaceContainerHighest],
    onSurface: [hexFromArgb(ink[1]), hexFromArgb(ink[2])],
    onSurfaceVariant: [hexFromArgb(ink2[1]), hexFromArgb(ink2[2])],
    onPrimary: [off, dark.onPrimary],
    onSecondary: [off, dark.onSecondary],
    onTertiary: [off, dark.onTertiary],
    onError: [off, dark.onError],
    ...WARNING,
  };
}

/** Every colour as plain CSS for one seed, for a page with no ThemeProvider: the docs site. */
export function themeRoles(hex: string): Record<string, string> {
  const [light, dark] = [colorScheme({ seed: hex, spec: SPEC }), colorScheme({ seed: hex, dark: true, spec: SPEC })];
  const picked = palette(hex);
  const out: Record<string, string> = {};
  for (const role of colorRoles) {
    const [l, d] = picked[role] ?? [light[role], dark[role]];
    out[`--md-sys-color-${role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = `light-dark(${l}, ${d})`;
  }
  out["--ydw-color-warning-container"] = `light-dark(${WARNING.warningContainer.join(", ")})`;
  out["--ydw-color-on-warning-container"] = `light-dark(${WARNING.onWarningContainer.join(", ")})`;
  return { ...out, ...extras(hex) };
}
