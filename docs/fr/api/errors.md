# Erreurs

Une erreur du paquet est une `GwenRendererCanvasError`. Son `code` commence par `RENDERER_CANVAS:`, et `docsUrl` est l'adresse de son paragraphe ici. Les codes sont dans `RendererCanvasErrorCodes`.

### RENDERER_CANVAS:CONTEXT_UNAVAILABLE {#renderer-canvas-context-unavailable}

Le navigateur ne donne pas de contexte 2D : le jeu ne peut pas être dessiné. L'erreur est sur `engine.errors` : le moteur continue, sans canvas.

Utilisez un navigateur qui dessine en 2D sur un canvas, et fermez les pages qui ont beaucoup de canvas.

### RENDERER_CANVAS:LOOK_NOT_DRAWN {#renderer-canvas-look-not-drawn}

Le navigateur refuse de dessiner une apparence, une carte ou un décor : son fichier est cassé depuis son chargement, une partie est trop grande pour un canvas, ou Safari ne peut pas la répéter. L'erreur est sur `engine.errors`, avec sa `cause` : une fois par apparence, pour chaque fichier et chaque cause. Les autres sont dessinées. Un `set` essaie de nouveau : donnez une autre image, ou une partie plus petite. Pour répéter un fichier SVG dans Safari, écrivez sa largeur (`width`) et sa hauteur (`height`), en pixels, dans le fichier.

### RENDERER_CANVAS:NOT_MOUNTED {#renderer-canvas-not-mounted}

`getLayerElement` du service `renderer:canvas` a été appelé alors que le canvas n'est pas dans la page : avant le démarrage du moteur, après sa fin, après le retrait du plugin, ou après un montage qui a échoué.

Lisez le canvas pendant que le moteur tourne avec le plugin. Si c'est le cas, le montage a échoué : regardez `engine.errors`.

### RENDERER_CANVAS:TWO_COPIES {#renderer-canvas-two-copies}

Le jeu a deux copies du paquet : le plugin vient de l'une, l'apparence ou le texte de l'autre. Rien ne s'afficherait. Un test qui donne son propre service `renderer:canvas` reçoit aussi cette erreur.

Lancez `npm ls @gwenjs/renderer-canvas` (ou `pnpm why`, `yarn why`), et donnez la même version à tous ceux qui le demandent.

## Autres erreurs possibles

- `CORE:OUTSIDE_ACTOR_CONTEXT` : `useBox` ou `useImage` a été appelée hors de la factory d'un acteur.
- `CORE:OUTSIDE_CLEANUP_CONTEXT` : `useHudText`, `useTiles` ou `useScenery` a été appelée hors de la factory d'un acteur, d'un système ou d'une scène.
- `CORE:OUTSIDE_ENGINE_CONTEXT` : `preloadImage` a été appelée là où il n'y a pas de moteur. Appelez-la dans la fonction donnée à `onPreload` elle-même.
- `VITE:CONTRACT_ENTRY_MISSING` au build : le module n'est pas dans `gwen.config.ts`.
- `CORE:PLUGIN_NOT_FOUND` dans un test : le moteur n'a pas de moteur de rendu. Installez `CanvasRendererPlugin()` avec `engine.use()`.
- `APP:CONFIG_INVALID` au build, `CORE:PLUGIN_OPTIONS_INVALID` avec `engine.use()` : `order` n'est pas un nombre entier de -2147483648 à 2147483646.
- `RENDERER:IMAGE_LOAD_FAILED` : un fichier n'est pas là. Elle arrive sur `engine.errors`, une fois par demande, et `preloadImage` rejette avec elle.
- `RENDERER:TILES_INVALID` : la grille de `useTiles` est fausse. En développement, l'appel la lance, ou elle arrive sur `engine.errors` une fois l'image chargée.
- `RENDERER:CANVAS_UNAVAILABLE` : la `cause` de `RENDERER_CANVAS:LOOK_NOT_DRAWN` quand le navigateur ne donne pas de canvas pour une carte ou un décor. Utilisez moins de canvas, ou des canvas plus petits.
- `RENDERER:LAYER_ORDER_CONFLICT` : un autre moteur de rendu a le même `order`.
