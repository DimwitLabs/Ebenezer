import { DynamicScheme, Hct, Variant, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type Theme = "system" | "light" | "dark";

const KEY = "ebenezer.theme";
const SEED_KEY = "ebenezer.seed";
export const DEFAULT_SEED = "#006c4b";

export function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

// What the page is themed by. The kit's ThemeProvider paints it; these only say what to paint.
let now = { mode: savedTheme(), seed: savedSeed() };
const watchers = new Set<() => void>();
const set = (next: Partial<typeof now>) => {
  now = { ...now, ...next };
  watchers.forEach((w) => w());
};
export const useThemeChoice = () =>
  useSyncExternalStore(
    (w) => (watchers.add(w), () => watchers.delete(w)),
    () => now,
  );

// The charts watch data-theme, so it is kept beside the mode the provider takes.
export function markTheme(t: Theme) {
  if (t === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", t);
}

// Painted before it returns, as a view transition pictures the page the moment its callback ends.
export function applyTheme(t: Theme) {
  remember(KEY, t);
  flushSync(() => set({ mode: t }));
}

// Browser bars follow theme-color, which only knows the system theme, so it is set from the page's own background.
export function paintBars() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.body).backgroundColor);
}
globalThis.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", paintBars);

// Storage can be blocked; the choice still applies for this visit.
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

export function savedSeed(): string {
  try {
    const s = localStorage.getItem(SEED_KEY);
    return s && /^#[0-9a-f]{6}$/i.test(s) ? s : DEFAULT_SEED;
  } catch {
    return DEFAULT_SEED;
  }
}

export function schemes(hex: string) {
  const source = Hct.fromInt(argbFromHex(hex));
  const scheme = (isDark: boolean) => new DynamicScheme({ sourceColorHct: source, variant: Variant.TONAL_SPOT, isDark, contrastLevel: 0 });
  return { light: scheme(false), dark: scheme(true) };
}

// Three greys from the seed's neutrals, none black; the tones are checked against every surface.
export function inks(s: DynamicScheme): [string, number, number][] {
  return [
    ["on-surface", s.neutralPalette.tone(20), s.neutralPalette.tone(88)],
    ["on-surface-variant", s.neutralVariantPalette.tone(35), s.neutralVariantPalette.tone(76)],
    ["on-surface-faint", s.neutralVariantPalette.tone(42), s.neutralVariantPalette.tone(64)],
  ];
}

// Light containers sit above Material's 96/94/92/90, still on the seed's neutral palette: the stock greys read heavy as page and field fills.
// Cards take 99.6, near white but not white, to stay a step above the 98 page.
const LIGHT_CONTAINERS = { "surface-container-lowest": 99.6, "surface-container-low": 99, "surface-container": 98, "surface-container-high": 96, "surface-container-highest": 94 };
export const lifted = (s: DynamicScheme, role: keyof typeof LIGHT_CONTAINERS) => s.neutralPalette.tone(LIGHT_CONTAINERS[role]);

// No pure white: text on filled colours takes tone 98 of the seed's neutral.
export const cream = (s: DynamicScheme) => s.neutralPalette.tone(98);

/** Colours the kit has no role for: the faint ink, the ink on a swatch, and the chart colours each with the ink that reads on it. */
export function extras(hex: string): Record<string, string> {
  const { light } = schemes(hex);
  const pair = (l: number, d: number) => `light-dark(${hexFromArgb(l)}, ${hexFromArgb(d)})`;
  const [, , faint] = inks(light);
  const out: Record<string, string> = { "--md-sys-color-on-surface-faint": pair(faint[1], faint[2]), "--md-sys-color-on-swatch": hexFromArgb(cream(light)) };
  const dark = light.neutralPalette.tone(10);
  series(hex).forEach(([l, d, lightIsPale], i) => {
    out[`--series-${i + 1}`] = pair(l, d);
    out[`--on-series-${i + 1}`] = pair(lightIsPale ? dark : cream(light), dark);
  });
  return out;
}

// Seven hues round the wheel: adjacent bars at least two steps apart, wheel neighbours at different tones.
const SPREAD = [0, 3, 5, 1, 4, 2, 6];

// The paler light tone takes dark ink and the deeper one cream; every dark-mode tone is pale.
function series(hex: string): [light: number, dark: number, lightIsPale: boolean][] {
  const hue = Hct.fromInt(argbFromHex(hex)).hue;
  return SPREAD.map((k) => {
    const h = (hue + (k * 360) / 7) % 360;
    const odd = k % 2;
    return [Hct.from(h, 48, odd ? 58 : 42).toInt(), Hct.from(h, 40, odd ? 84 : 72).toInt(), !!odd];
  });
}

// Mail clients ignore dark-mode styles, so the emailed report gets light colours only.
export function reportPalette(hex: string): Record<string, string> {
  const { light: s } = schemes(hex);
  const [ink, ink2, ink3] = inks(s).map(([, l]) => l);
  const roles: Record<string, number> = {
    primary: s.primary,
    onPrimary: cream(s),
    page: cream(s),
    card: s.neutralPalette.tone(96),
    hero: s.primaryContainer,
    onHero: s.onPrimaryContainer,
    tag: s.neutralPalette.tone(94),
    rule: s.neutralPalette.tone(92),
    line: s.outlineVariant,
    ink,
    ink2,
    ink3,
    chip: s.secondaryContainer,
    onChip: s.onSecondaryContainer,
    note: s.tertiaryContainer,
    onNote: s.onTertiaryContainer,
    error: s.error,
    alert: s.errorContainer,
    onAlert: s.onErrorContainer,
  };
  const out = Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, hexFromArgb(v)]));
  out.heroInk2 = mix(s.onPrimaryContainer, s.primaryContainer, 0.78);
  return out;
}

function mix(a: number, b: number, t: number): string {
  const ch = (x: number, sh: number) => (x >> sh) & 255;
  const m = (sh: number) => Math.round(ch(a, sh) * t + ch(b, sh) * (1 - t));
  return hexFromArgb((255 << 24) | (m(16) << 16) | (m(8) << 8) | m(0));
}

export function applySeed(hex: string) {
  remember(SEED_KEY, hex);
  set({ seed: hex });
}
