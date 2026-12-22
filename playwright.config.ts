import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.mjs",
  workers: 1,
  timeout: 150000,
  reporter: "line",
  use: {
    baseURL: "http://127.0.0.1:5190",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    viewport: { width: 1440, height: 960 },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5190 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5190",
    env: {
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_PUBLISHABLE_KEY: "test-only",
    },
    reuseExistingServer: false,
  },
});
