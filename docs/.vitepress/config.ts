import { defineConfig } from "vitepress";

export default defineConfig({
  title: "@gwenjs/renderer-canvas",
  description: "Canvas 2D renderer for the GWEN game framework",
  base: "/renderer-canvas/",
  locales: {
    root: {
      label: "English",
      lang: "en",
      themeConfig: {
        sidebar: [
          { text: "Guide", items: [{ text: "Draw a game on a canvas", link: "/" }] },
          {
            text: "API",
            items: [
              { text: "useBox() and useImage()", link: "/api/visual" },
              { text: "useTiles() and useScenery()", link: "/api/backdrop" },
              { text: "useHudText()", link: "/api/hud" },
              { text: "Errors", link: "/api/errors" },
            ],
          },
        ],
      },
    },
    fr: {
      label: "Français",
      lang: "fr",
      link: "/fr/",
      themeConfig: {
        sidebar: [
          { text: "Guide", items: [{ text: "Dessiner un jeu sur un canvas", link: "/fr/" }] },
          {
            text: "API",
            items: [
              { text: "useBox() et useImage()", link: "/fr/api/visual" },
              { text: "useTiles() et useScenery()", link: "/fr/api/backdrop" },
              { text: "useHudText()", link: "/fr/api/hud" },
              { text: "Erreurs", link: "/fr/api/errors" },
            ],
          },
        ],
      },
    },
  },
});
