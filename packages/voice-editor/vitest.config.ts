import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    name: "voice-editor",
    environment: "jsdom",
    server: {
      deps: { inline: ["@nyaapet/tsz-frontend-core", "@nyaapet/ui"] }
    },
    css: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"]
  }
});
