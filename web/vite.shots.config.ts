import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import pkg from "./package.json" with { type: "json" };

const web = fileURLToPath(new URL(".", import.meta.url));

// The site's screenshots come from the real app on sample data; this serves it for shots/capture.mjs and is never deployed.
export default defineConfig({
  root: `${web}shots`,
  publicDir: `${web}public`,
  define: { __VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    {
      // The statement dialog reads PDFs in the browser; here any file becomes the demo's pretend CAS.
      name: "demo-statement",
      enforce: "pre",
      resolveId(source, importer) {
        if (!importer?.endsWith("StatementDialog.tsx")) return null;
        if (source === "../lib/statement") return `${web}shots/statement.ts`;
        if (source === "../lib/pdf") return `${web}shots/pdf.ts`;
        return null;
      },
    },
  ],
  cacheDir: `${web}node_modules/.vite-shots`,
  server: { port: 5180 },
});
