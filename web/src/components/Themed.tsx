import { ThemeProvider } from "@dimwitlabs/youdimwit";
import { useEffect, useLayoutEffect, useMemo, type ComponentProps, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { SPEC, palette } from "../lib/palette";
import { extras, markTheme, paintBars, useThemeChoice } from "../lib/theme";

const TYPEFACE = { brand: '"Bricolage Grotesque Variable"', plain: '"Roboto Flex Variable", system-ui, -apple-system, sans-serif' };

const RouterLink = ({ href, ...rest }: ComponentProps<"a"> & { href: string }) => <Link to={href} {...rest} />;

export default function Themed({ children }: { children: ReactNode }) {
  const { mode, seed } = useThemeChoice();
  const picked = useMemo(() => palette(seed), [seed]);
  useLayoutEffect(() => {
    markTheme(mode);
    for (const [k, v] of Object.entries(extras(seed))) document.documentElement.style.setProperty(k, v);
  }, [mode, seed]);
  useEffect(paintBars, [mode, seed]);
  return (
    <ThemeProvider global seed={seed} mode={mode} spec={SPEC} palette={picked} typeface={TYPEFACE} link={RouterLink} icons="outlined">
      {children}
    </ThemeProvider>
  );
}
