import { paletteContrast } from "@dimwitlabs/youdimwit";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "vitest";

import { SPEC, palette, themeRoles } from "./palette";
import { DEFAULT_SEED } from "./theme";

test.each([DEFAULT_SEED, "#6750a4", "#b3261e", "#00639b", "#7d5700"])("the hand-picked colours read on their surfaces for %s", (seed) => {
  expect(paletteContrast({ seed, spec: SPEC, palette: palette(seed) })).toEqual([]);
});

// The docs site cannot load the kit, so its colours are a file kept beside it. After a colour change: WRITE_ROLES=1 npm test
test("the docs' colours are the app's for the default seed", () => {
  const file = new URL("../../../docs/src/css/roles.css", import.meta.url);
  const roles = themeRoles(DEFAULT_SEED);
  const css = `/* Written by web/src/lib/theme.test.ts. Do not edit. */\n:root {\n${Object.entries(roles)
    .map(([k, v]) => `  ${k}: ${v};\n`)
    .join("")}}\n`;
  if (process.env.WRITE_ROLES) writeFileSync(file, css);
  for (const k of ["--md-sys-color-primary", "--md-sys-color-on-surface-faint", "--series-7", "--on-series-7", "--ydw-color-warning-container"]) expect(roles[k]).toBeTruthy();
  expect(readFileSync(file, "utf8")).toBe(css);
});
