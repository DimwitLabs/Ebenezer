import "@fontsource-variable/roboto-flex/wdth.css";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "./design-system/layers.css";
import "@dimwitlabs/youdimwit/styles.css";
import "./design-system/skin.css";
import "./design-system/design-system.css";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import Themed from "./components/Themed";

// A new version replaces the old version's lazy files, so a page opened before the update fails to load them; reloading fetches
// the new version. Once a minute at most, so a file that is truly missing cannot loop the page.
window.addEventListener("vite:preloadError", (e) => {
  try {
    const last = Number(sessionStorage.getItem("reloadedForUpdate") ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem("reloadedForUpdate", String(Date.now()));
  } catch {
    return;
  }
  e.preventDefault();
  location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Themed>
      <App />
    </Themed>
  </StrictMode>,
);
