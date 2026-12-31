# @gwenjs/renderer-canvas

Dessine un jeu 2D de [GWEN](https://github.com/gwenjs/gwen) sur un canvas, sans autre bibliothèque.

Travail en cours : rien n'est encore sur npm. Le plan est dans [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

## Installer le moteur de rendu

Listez le module dans `gwen.config.ts` :

```ts
import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";

export default defineConfig({
  mainScene: "level",
  modules: [rendererCanvas({ order: 0 })],
});
```

`order` est la place du canvas parmi les couches de la page : un nombre entier, 0 par défaut, 2147483646 au plus. Le plus grand est devant. Deux moteurs de rendu ne peuvent pas avoir le même `order`.

## Dessiner une boîte

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useBox } from "#gwen/visual";

export const Hero = defineActor("Hero", () => {
  const transform = useTransform();
  const body = useBox({ w: 16, h: 24, color: "#c5a", anchor: [0.5, 1] });
  return { transform, hit: () => body.set({ color: "#f00" }) };
});
```

La boîte suit l'acteur : sa place, sa rotation et son échelle. y va vers le bas, une unité est un pixel CSS au zoom 1, et `anchor` est le point de la boîte posé sur l'acteur. Un `order` plus grand est devant ; à égalité, c'est la dernière boîte créée. Sans caméra, ou avec une caméra en perspective, (0, 0) est le milieu de l'écran. Le build relie `#gwen/visual` à ce paquet. Si un autre moteur de rendu du jeu l'a aussi, choisissez avec `contracts: { visual: "@gwenjs/renderer-canvas" }` dans la config.

## Dessiner une image

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useImage } from "#gwen/visual";

export const Knight = defineActor("Knight", () => {
  useTransform();
  const image = { kind: "image", key: "hero", url: "/hero.png" } as const;
  const body = useImage({ image, frame: [0, 0, 16, 16], w: 32, pixelated: true });
  return { step: () => body.set({ frame: [16, 0, 16, 16] }) };
});
```

Rien n'est dessiné avant que le fichier soit là : `preloadImage` dans `onPreload` l'attend. Les autres champs, et la mémoire que prend un `tint`, sont dans [useBox() et useImage()](./api/visual.md).

## Afficher un texte

`useHudText` de `#gwen/hud` fixe un score ou un chronomètre dans un coin de l'écran. Ses règles sont dans [useHudText()](./api/hud.md).

## Sa vitesse

Le travail du processeur pour une image d'un jeu où 1 000 dessins de 32 sur 32 bougent, dans une fenêtre de 1280 sur 720. Chaque jeu a un seul moteur de rendu. Mesuré avec Chromium sur un Apple M4 Max, le 30 décembre 2026 :

| | Ce paquet | `@gwenjs/renderer-html` |
|---|---|---|
| Le processeur dessine | 2,4 ms | 7,3 ms |
| La carte graphique dessine | 2,8 ms | 5,6 ms |

C'est le travail de tous les threads du navigateur : script, styles, mise en page, peinture et dessin. L'image elle-même est plus courte, car des threads travaillent en même temps. Il ne compte pas le travail de la carte graphique, et ne dit pas combien d'images par seconde a un vrai jeu. Une autre machine donne d'autres temps et un autre rapport : la CI mesure de nouveau les deux moteurs de rendu à chaque changement, dans un même passage. Un dessin de plus n'alloue rien dans la mémoire de JavaScript.

Prenez ce paquet pour un jeu où beaucoup d'images bougent. Gardez `@gwenjs/renderer-html` pour un jeu qui en a peu, ou si vous voulez styler ou inspecter chaque image comme un élément de la page.

## Le canvas

- Le canvas remplit le conteneur du jeu. Il a un pixel pour chaque pixel de l'écran : il est net sur un écran dense, et il suit un redimensionnement. Pour donner une taille ou une place au jeu, stylez son conteneur : un style sur `canvas` ne le fait pas. Dans une page que vous écrivez, un `body` vide n'a pas besoin de CSS : le canvas prend la hauteur que GWEN donne. Un autre conteneur a besoin d'une hauteur : sans elle, un jeu qui prend la taille de son conteneur ne se voit pas.
- Un `body` avec un texte ou un padding, et sans hauteur, donne sa petite hauteur au canvas, donc l'image est écrasée : écrivez `html, body { height: 100%; margin: 0 }`, ou mettez le jeu dans un élément à lui.
- Un jeu qui a sa propre taille, donnée par un `screenSizeProvider`, est étiré à son conteneur. Donnez à ce conteneur une largeur et une hauteur dans le rapport du jeu : sans elles, l'image est déformée. `@gwenjs/input` donne le pointeur en pixels de la page : dans un jeu étiré, il n'est donc pas à la même place que dans l'image. Un conteneur qui se replie à une hauteur de 0 laisse sortir un tel jeu : écrivez `overflow: hidden` dessus.
- Sur un écran dont la densité n'est pas un nombre entier, comme 1,25 ou 1,5, le canvas est net dans Chromium, à toute place dans la page. Juste après un changement de place ou de taille du jeu, une image peut être légèrement floue : un jeu qui bouge dans sa page à chaque image peut le rester tant qu'il bouge. Firefox et Safari n'y sont pas mesurés : Safari ne dit pas à une page combien de pixels couvre une boîte, donc l'image peut y être légèrement floue.
- Il est transparent là où rien n'est dessiné : on voit la page derrière lui. Donnez un `background` à la page en CSS.
- Il quitte la page avec le moteur. Ce qui peut échouer est dans [Erreurs](./api/errors.md).
