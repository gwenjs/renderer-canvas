import { defineConfig } from "vitepress";

export default defineConfig({
  title: "@gwenjs/renderer-canvas",
  description: "Canvas 2D renderer for the GWEN game framework",
  base: "/renderer-canvas/",
  locales: {
    root: { label: "English", lang: "en" },
    fr: { label: "Français", lang: "fr", link: "/fr/" },
  },
});
