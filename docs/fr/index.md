# @gwenjs/renderer-canvas

Dessine un jeu 2D de [GWEN](https://github.com/gwenjs/gwen) sur un canvas, sans autre bibliothèque.

Travail en cours : rien n'est encore sur npm, et le paquet dessine une image vide. Les boîtes, les images et les textes viennent ensuite : [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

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

`order` est la place du canvas parmi les couches de la page : un nombre entier, 0 par défaut. Le plus grand est devant. Deux moteurs de rendu ne peuvent pas avoir le même `order`.

## Le canvas

- Le canvas remplit le conteneur du jeu. Il a un pixel pour chaque pixel de l'écran : il est net sur un écran dense, et il suit un redimensionnement. Dans une page que vous écrivez, donnez à `html` et `body` une `height` de `100%` et une `margin` de `0` : avec une marge, le canvas est mis à l'échelle, et n'est pas net.
- Il est transparent là où rien n'est dessiné : on voit la page derrière lui. Donnez un `background` à la page en CSS.
- Il quitte la page avec le moteur. Ce qui peut échouer est dans [Erreurs](./api/errors.md).
