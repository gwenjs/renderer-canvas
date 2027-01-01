# useTiles() et useScenery()

Ce qui entoure les acteurs : une carte de tuiles, et des images comme un ciel ou une ligne de collines. Importez les deux de `#gwen/backdrop`, et appelez-les dans la factory d'une scène, d'un système ou d'un acteur.

```ts
import { defineScene, onPreload } from "@gwenjs/core/scene";
import { useScenery, useTiles } from "#gwen/backdrop";
import { preloadImage } from "#gwen/visual";

const sheet = { kind: "image", key: "sheet", url: "/sheet.png" } as const;
const hills = { kind: "image", key: "hills", url: "/hills.png" } as const;
const grid = { tiles: [0, 0, 0, 2, 1, 1, 1, 1], mapWidthTiles: 4, mapHeightTiles: 2, tileSizePx: 16 };

export const Level = defineScene("Level", () => {
  onPreload(async () => {
    await Promise.all([preloadImage(sheet), preloadImage(hills)]);
  });
  useScenery({ image: hills, repeat: "x", parallax: [0.5, 1], order: -1 });
  const ground = useTiles({ grid, image: sheet, pixelated: true, at: [0, 100] });
  ground.set({ opacity: 0.8 });
});
```

Les deux rendent un objet dont `set` change les champs que vous donnez, et garde les autres. Les champs, leurs valeurs par défaut et les règles sont ceux de [`#gwen/backdrop`](https://gwenjs.github.io/gwen/fr/api/backdrop), les mêmes avec chaque moteur de rendu. Cette page dit ce qui est propre à celui-ci.

## Collisions

L'objet donné à `buildTilemapPhysicsChunks` de `@gwenjs/physics2d` peut être la `grid` de `useTiles`. Avec la même place pour `origin` et `at`, les boîtes couvrent les tuiles dessinées.

## Sur le canvas

- Les décors sont sur le canvas du jeu. Ils sont dessinés avant les apparences de `#gwen/visual`, ou après elles avec `front: true`.
- Chaque bord d'une tuile prend un pixel entier de l'écran : il n'y a pas d'espace entre deux tuiles. Deux tuiles de même taille peuvent donc différer d'un pixel quand le zoom n'est pas un nombre entier.
- Une caméra qui tourne : les décors sont dessinés droits sur un deuxième canvas, et c'est lui qui est tourné. Son côté est la diagonale de la vue, et 4096 pixels au plus. Dans une vue plus grande, ils sont un peu flous pendant que la caméra tourne.
- Une carte, et un petit décor qui se répète, sont gardés dans les pixels du fichier. Un SVG y est donc flou quand il est agrandi, par le zoom ou par un écran dense. Un décor est dessiné depuis le fichier lui-même, et un SVG reste net, à partir de 256 pixels sur l'axe de `"x"` ou de `"y"`, et au-dessus de 512 pixels sur les deux axes avec `"both"` : donnez au fichier SVG une `width` et une `height` plus grandes.
- Une image que le navigateur refuse de dessiner donne [`RENDERER_CANVAS:LOOK_NOT_DRAWN`](./errors.md#renderer-canvas-look-not-drawn), une fois par cause. Les autres sont dessinées.

## Mémoire

- Une carte est dessinée par morceaux de 16 sur 16 tuiles, ou plus petits quand une tuile fait plus de 64 pixels. Un morceau est fait quand il est vu pour la première fois.
- Toutes les cartes d'un jeu gardent 64 Mo de morceaux. Au-dessus, le morceau vu il y a le plus longtemps est rendu en premier.
- Un morceau visible n'est jamais rendu. Une carte vue en entier est dessinée, même au-dessus de 64 Mo : 1 000 sur 1 000 tuiles de 16 pixels prennent 256 Mo. Pour une telle vue, dessinez une petite image de la carte avec `useScenery`.
- Une petite image avec `repeat: "both"` garde environ 4 Mo. Avec `"x"` ou `"y"`, elle garde une ligne de copies, longue d'environ 256 pixels.
- Le canvas d'une caméra qui tourne prend au plus 67 Mo. Il est rendu quand la caméra ne tourne plus.
- Tout est rendu quand le propriétaire se termine.
