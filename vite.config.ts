import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

import { releaseMode } from "./src/lib/release-mode";

// Every hosted preview stays disconnected, even when it inherits settings.
const mode = releaseMode(process.env);
const visualPreview = mode === "visual";

if (mode === "isolated-review") {
  process.env["VITE_SUPABASE_URL"] = "https://nimra-synthetic.invalid";
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = "synthetic-review";
} else if (visualPreview) {
  process.env["VITE_SUPABASE_URL"] = "https://nimra-preview.invalid";
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = "visual-preview";
}

export default defineConfig({
  define: {
    __NIMRA_VISUAL_PREVIEW__: JSON.stringify(visualPreview),
    __NIMRA_RELEASE_MODE__: JSON.stringify(mode),
  },
  plugins: [tanstackStart({ server: { entry: "server" } }), nitro(), viteReact(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: { host: "0.0.0.0", port: 8080, strictPort: true },
});
