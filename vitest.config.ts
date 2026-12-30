import { engineEntryAliases } from "@gwenjs/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // `#gwen/<x>` is an id of the build of a game: only Vite knows it.
  resolve: { alias: engineEntryAliases() },
  define: { __GWEN_DEV__: "true" },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Vite loads renderer-core, so the aliases reach the `#gwen/<x>` of its built file.
    server: { deps: { inline: ["@gwenjs/renderer-core"] } },
  },
});
