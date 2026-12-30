# useHudText()

Affiche un texte dans un coin de l'écran : un score, un nombre de vies, un chronomètre.

```ts
import { defineActor } from "@gwenjs/core/actor";
import { useHudText } from "#gwen/hud";

export const Score = defineActor("Score", () => {
  const text = useHudText("score", "top-left");
  let score = 0;
  return { add: () => text.set(`SCORE ${++score}`) };
});
```

Appelez-la dans la factory d'un acteur, d'un système ou d'une scène : `useHudText(name, corner)`, où `corner` est `"top-left"` ou `"top-right"`. `set` change le texte. Le build relie `#gwen/hud` à ce paquet. Si un autre moteur de rendu du jeu l'a aussi, choisissez avec `contracts: { hud: "@gwenjs/renderer-canvas" }` dans la config.

## Règles

- `name` est un nom pour votre CSS, pas une clé : deux acteurs qui demandent `score` ont chacun leur texte.
- Les textes d'un coin de l'écran, pas d'un viewport, sont empilés, le premier créé en haut. Un texte vide ne prend pas de place.
- Un texte s'affiche comme vous l'écrivez : les espaces sont gardés, `\n` commence une ligne, un texte long ne passe pas à la ligne tout seul, et le HTML est du simple texte.
- Il part avec son propriétaire. Il est caché quand sa scène dort, que son acteur attend dans son pool ou que le jeu met son système en pause, et il reste sous une scène modale.

## Au-dessus du canvas

Les textes ne sont pas dessinés sur le canvas : ce sont des éléments de la page, dans une couche au-dessus. Donc :

- **Un texte est toujours devant les images du jeu.** Aucun `order` d'un élément dessiné ne met une image devant lui.
- Un lecteur d'écran trouve les textes, et les lit tels qu'ils sont quand il y arrive. Il n'est pas averti de chaque changement.
- Un clic sur un texte va au jeu qui est dessous. Une capture du canvas seul, avec `toDataURL`, n'a aucun texte.

La couche est à la place 100 parmi les couches de la page, ou une au-dessus du canvas quand l'`order` du canvas est de 100 ou plus. Une couche d'un autre moteur de rendu avec un `order` plus grand est devant les textes, et avec le même elle peut l'être : donnez-lui-en un autre.

## Style

Blanc avec un bord sombre, 22px à chasse fixe : il se lit sur tous les fonds. Une seule règle simple de votre part gagne, où que soit votre feuille, mais pas dans un `@layer`, ni avec `*` ou `:where(...)` seul : `[data-gwen-hud="score"] { color: gold }`.
