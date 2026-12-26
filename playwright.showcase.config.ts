import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:3142";
export default defineConfig({
  testMatch: "**/showcase.spec.ts",
  webServer: {
    command: "NEXT_PUBLIC_SHOWCASE=1 npm start -- -H 127.0.0.1 -p 3142",
    url: baseURL,
  },
  use: { baseURL, reducedMotion: "reduce" },
});
