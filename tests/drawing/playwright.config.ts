import { defineConfig } from "@playwright/test";

const url = "http://localhost:4173";

export default defineConfig({
  testMatch: "*.pw.ts",
  use: { baseURL: url },
  webServer: {
    command:
      "../../node_modules/.bin/gwen build && ../../node_modules/.bin/gwen preview --port 4173",
    url,
  },
});
