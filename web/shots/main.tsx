import "@fontsource-variable/roboto-flex/wdth.css";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "../src/design-system/layers.css";
import "@dimwitlabs/youdimwit/styles.css";
import "../src/design-system/skin.css";
import "../src/design-system/design-system.css";
import "../src/styles.css";
import "./demo.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Outlet } from "react-router-dom";

import { Root } from "../src/App";
import Themed from "../src/components/Themed";
import { SnackProvider } from "../src/design-system/Snack";
import { SessionProvider } from "../src/lib/session";
import { applyTheme } from "../src/lib/theme";
import { installDemoApi } from "./api";

const params = new URLSearchParams(location.search);
const path = params.get("path") || "/p/family";
const embed = params.get("embed") === "1";

installDemoApi();
if (embed) document.documentElement.setAttribute("data-embed", "");
const theme = params.get("theme");
if (theme === "light" || theme === "dark") applyTheme(theme);

// An embed is the screen alone, in the same container the app's main area uses.
const bare = (
  <div className="main">
    <main className="view">
      <Outlet />
    </main>
  </div>
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Themed>
      <MemoryRouter initialEntries={[path]}>
        <SnackProvider>
          <SessionProvider>
            <Root shell={embed ? bare : undefined} />
          </SessionProvider>
        </SnackProvider>
      </MemoryRouter>
    </Themed>
  </StrictMode>,
);
