# useHudText()

Shows a text in a corner of the screen: a score, a number of lives, a timer.

```ts
import { defineActor } from "@gwenjs/core/actor";
import { useHudText } from "#gwen/hud";

export const Score = defineActor("Score", () => {
  const text = useHudText("score", "top-left");
  let score = 0;
  return { add: () => text.set(`SCORE ${++score}`) };
});
```

Call it in the factory of an actor, a system or a scene: `useHudText(name, corner)`, where `corner` is `"top-left"` or `"top-right"`. `set` changes the text. The build links `#gwen/hud` to this package. If another renderer of the game has it too, choose with `contracts: { hud: "@gwenjs/renderer-canvas" }` in the config.

## Rules

- `name` is a name for your CSS, not a key: two actors that ask for `score` have each their text.
- The texts of a corner of the screen, not of a viewport, are stacked, the first made on top. An empty one takes no place.
- A text shows as you write it: spaces are kept, `\n` starts a line, a long one is not wrapped, and HTML is plain text.
- It goes away with its owner. It is hidden while its scene sleeps, its actor waits in its pool or the game pauses its system, and it stays under a modal scene.

## Over the canvas

The texts are not drawn on the canvas: they are elements of the page, in a layer over it. So:

- **A text is always in front of the pictures of the game.** No `order` of a look puts a picture before it.
- A screen reader finds the texts, and reads them as they are when it comes to them. It is not told of each change.
- A click on a text goes to the game under it. A capture of the canvas alone, with `toDataURL`, has no text.

The layer is at the place 100 among the layers of the page, or one above the canvas when the `order` of the canvas is 100 or more. A layer of another renderer with a higher `order` is in front of the texts, and one with the same can be: give it another.

## Style

White with a dark edge, 22px monospace: it can be read on any background. One simple rule of yours wins, wherever your sheet is, but not inside `@layer`, nor with `*` or `:where(...)` alone: `[data-gwen-hud="score"] { color: gold }`.
