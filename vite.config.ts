import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// This branch is for visual review. A local integration test may use an
// explicitly configured loopback fixture. Hosted builds default to read-only.
const fixtureUrl = process.env["VITE_SUPABASE_URL"];
const localAuthFixture =
  process.env["NIMRA_LOCAL_AUTH_QA"] === "1" &&
  !process.env["VERCEL"] &&
  !!fixtureUrl &&
  /^http:\/\/127\.0\.0\.1:\d+$/.test(fixtureUrl);
const visualPreview = !localAuthFixture;

if (visualPreview) {
  process.env["VITE_SUPABASE_URL"] = "https://nimra-preview.invalid";
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = "visual-preview";
}

export default defineConfig({
  define: {
    __NIMRA_VISUAL_PREVIEW__: JSON.stringify(visualPreview),
  },
  plugins: [tanstackStart({ server: { entry: "server" } }), nitro(), viteReact(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: { host: "0.0.0.0", port: 8080, strictPort: true },
});
