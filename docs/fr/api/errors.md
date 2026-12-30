# Erreurs

Une erreur du paquet est une `GwenRendererCanvasError`. Son `code` commence par `RENDERER_CANVAS:`, et `docsUrl` est l'adresse de son paragraphe ici. Les codes sont dans `RendererCanvasErrorCodes`.

### RENDERER_CANVAS:CONTEXT_UNAVAILABLE {#renderer-canvas-context-unavailable}

Le navigateur ne donne pas de contexte 2D : le jeu ne peut pas être dessiné. L'erreur est sur `engine.errors` : le moteur continue, sans canvas.

Utilisez un navigateur qui dessine en 2D sur un canvas, et fermez les pages qui ont beaucoup de canvas.

### RENDERER_CANVAS:LOOK_NOT_DRAWN {#renderer-canvas-look-not-drawn}

Le navigateur refuse de dessiner un élément : son fichier est cassé depuis son chargement, ou une partie est trop grande pour un canvas. L'erreur est sur `engine.errors`, une fois par élément, avec sa `cause`. Les autres sont dessinés. Un `set` essaie de nouveau : donnez une autre image, ou une partie plus petite.

### RENDERER_CANVAS:NOT_MOUNTED {#renderer-canvas-not-mounted}

`getLayerElement` du service `renderer:canvas` a été appelé alors que le canvas n'est pas dans la page : avant le démarrage du moteur, après sa fin, après le retrait du plugin, ou après un montage qui a échoué.

Lisez le canvas pendant que le moteur tourne avec le plugin. Si c'est le cas, le montage a échoué : regardez `engine.errors`.

### RENDERER_CANVAS:TWO_COPIES {#renderer-canvas-two-copies}

Le jeu a deux copies du paquet : le plugin vient de l'une, l'élément ou le texte de l'autre. Il ne s'afficherait pas. Un test qui donne son propre service `renderer:canvas` reçoit aussi cette erreur.

Lancez `npm ls @gwenjs/renderer-canvas` (ou `pnpm why`, `yarn why`), et donnez la même version à tous ceux qui le demandent.

## Autres erreurs possibles

- `CORE:OUTSIDE_CLEANUP_CONTEXT` : `useHudText` a été appelée hors de la factory d'un acteur, d'un système ou d'une scène.
- `APP:CONFIG_INVALID` au build, `CORE:PLUGIN_OPTIONS_INVALID` avec `engine.use()` : `order` n'est pas un nombre entier de -2147483648 à 2147483646.
- `RENDERER:IMAGE_LOAD_FAILED` : un fichier n'est pas là. Elle arrive sur `engine.errors`, une fois par demande, et `preloadImage` rejette avec elle.
- `RENDERER:LAYER_ORDER_CONFLICT` : un autre moteur de rendu a le même `order`.
