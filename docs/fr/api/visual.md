# useBox(), useImage() et preloadImage()

L'apparence d'un acteur : une boîte d'une couleur, ou une image. Importez-les de `#gwen/visual`, et appelez `useBox` et `useImage` dans la factory de l'acteur. Un acteur peut avoir plusieurs apparences.

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { defineScene, onPreload } from "@gwenjs/core/scene";
import { preloadImage, useBox, useImage } from "#gwen/visual";

const sheet = { kind: "image", key: "hero", url: "/hero.png" } as const;

export const Hero = defineActor("Hero", () => {
  useTransform();
  useBox({ w: 20, h: 6, color: "#000", round: true, opacity: 0.3 });
  const body = useImage({ image: sheet, frame: [0, 0, 16, 24], h: 48, anchor: [0.5, 1], pixelated: true });
  return { turn: (left: boolean) => body.set({ flipX: left }) };
});

export const Level = defineScene("Level", () => {
  onPreload(() => preloadImage(sheet));
});
```

Les deux rendent un objet dont `set` change les champs que vous donnez, et garde les autres. Ici, l'ombre est aux pieds : le point de l'acteur est le milieu du bas de l'image.

## Les champs communs

| Champ | Par défaut | Sens |
|---|---|---|
| `w`, `h` | voir plus bas | La taille en unités du monde : une unité est un pixel CSS au zoom 1 |
| `anchor` | `[0.5, 0.5]` | Le point de l'apparence posé sur l'acteur : `[0, 0]` est son coin en haut à gauche, `[1, 1]` celui en bas à droite. Il peut être en dehors |
| `order` | `0` | Un plus grand est devant, et 0.5 va entre 0 et 1. À égalité, c'est l'apparence créée en dernier |
| `opacity` | `1` | De 0 à 1 |
| `visible` | `true` | `false` cache l'apparence |

## Les champs de useBox()

`w`, `h` et `color` sont obligatoires. `color` est `#rgb` ou `#rrggbb`. `round: true` dessine l'ellipse de la boîte.

## Les champs de useImage()

Seul `image` est obligatoire.

| Champ | Par défaut | Sens |
|---|---|---|
| `image` | | Le fichier, à son `url`. `key` est un nom pour le jeu : il ne change rien ici |
| `frame` | le fichier | `[x, y, w, h]` : la partie à dessiner, en pixels du fichier |
| `repeat` | aucun | `[w, h]` en unités du monde : remplit l'apparence de copies de cette taille, depuis son coin en haut à gauche. Un `flip` les retourne toutes ensemble |
| `flipX`, `flipY` | `false` | Retourne l'image. Sa boîte ne bouge pas |
| `tint` | aucun | `#rgb` ou `#rrggbb` : multiplie les couleurs. `undefined` l'enlève |
| `pixelated` | `false` | Garde des pixels nets. Un `set` de ce champ ne fait rien |

Sans `w` ni `h`, la taille est celle de la `frame`, ou du fichier : une unité pour un pixel. Avec un des deux, l'autre garde les proportions. Avec `repeat`, une taille que vous ne donnez pas est celle d'une copie. Un `set` de `w`, `h`, `frame`, `repeat` ou `image` recalcule une taille que vous n'avez jamais donnée. Une taille de 0 ou moins ne dessine rien.

## Règles

- Une apparence suit son acteur : sa place, sa rotation et son échelle. Un acteur sans transform 2D est en (0, 0).
- Une apparence est cachée quand son acteur attend dans son pool, quand le jeu le met en pause et quand sa scène dort. Sous une scène modale, elle est encore dessinée. Une apparence part avec son acteur.
- Chaque viewport montre le jeu avec sa propre caméra. Dans un viewport sans caméra, ou avec une caméra en perspective, (0, 0) est le milieu du viewport.
- Rien n'est dessiné avant que le fichier soit là. `preloadImage` donne une promesse qui se termine quand il l'est, ou qui rejette avec `RENDERER:IMAGE_LOAD_FAILED`.
- Rendez-la depuis `onPreload`, et la scène a ses images dès son premier affichage. Si un fichier n'est pas là, la scène ne s'ouvre pas : le jeu reste sur la scène en cours, avec `CORE:SCENE_PRELOAD_FAILED`. Pour la première scène, le jeu ne démarre pas. Sans préchargement, la scène s'ouvre, cette apparence n'est pas dessinée, et l'erreur est sur `engine.errors`.
- Un fichier d'une autre origine a besoin de l'en-tête `Access-Control-Allow-Origin`.
- Un `tint`, une `frame` qui se répète, une `frame` sans `pixelated` et toute `frame` d'un SVG gardent chacun une copie de leur partie en mémoire. Les apparences qui ont la même partie et la même teinte la partagent, et elle est libérée avec la dernière. Une partie `pixelated` d'un PNG, dessinée depuis le fichier, peut montrer une ligne de ce qui est à côté dans Safari, quand son bord tombe exactement au milieu d'un pixel de l'écran : laissez un pixel vide entre les parties du fichier.
- Dans Safari, une image `pixelated` qui se répète garde ses copies sur un seul canvas, en pixels du fichier, partagé de la même façon : Safari les lisserait. Il prend au plus 4 millions de pixels, soit 16 Mo, et 32 768 par côté. Pour un sol plus grand, les copies sont dessinées sans lui, et leurs pixels ont des bords flous dans Safari : coupez le sol en plusieurs images. Un sol de 1 280 par 720 prend 8 Mo avec des copies de 16 ou de 64 pixels.
- Un SVG qui se répète est aussi net que le fichier dessiné seul : une copie est dessinée sur un canvas en pixels de l'écran, et le motif est fait avec elle. Il y a un canvas par puissance de deux que le zoom traverse : une image de 40 sur 20 en copies de sa taille prend 3 Ko à une densité de 1, et 13 Ko à 2. Ils sont gardés jusqu'à la fin de la dernière apparence qui a la même partie. Un canvas prend au plus 16 Mo : au-delà, l'image est moins nette. Deux cas restent flous quand ils sont agrandis : un fichier `blob:`, et un fichier dont l'adresse n'a pas d'extension quand le navigateur ne donne pas son `contentType`, ce que Safari ne fait jamais. Un SVG avec un `tint` ou une `frame` passe aussi par de tels canvas : rien ne se voit de ce qui est à côté d'une partie. Une partie de plus de 16 Mo, ou d'un fichier dans l'un de ces deux cas, est dessinée depuis le fichier quand elle est `pixelated` : une ligne de ce qui est à côté peut se voir. Avec un `tint`, un canvas n'est agrandi que jusqu'à 2 Mo, car chacun de ses pixels est calculé : un fichier de 800 sur 600 garde sa taille, et il est flou quand il est agrandi. Pour une grande image teintée, mettez la couleur dans le fichier.
- Dans Firefox, un SVG dessiné dans un autre rapport que le sien passe par un canvas, en mémoire : Firefox garderait son rapport, sans remplir la boîte. Il garde le rapport du fichier et couvre la boîte : une image de 40 sur 20 dessinée en 80 sur 80 prend 51 Ko à une densité de 1. Chaque canvas prend au plus 16 Mo : au-delà, l'image est moins nette. Il y en a un par partie d'un fichier, et il ne rétrécit pas quand la caméra recule. Les apparences qui dessinent la même partie le partagent si leur taille à l'écran est proche : chaque canvas fait deux fois, quatre fois, et ainsi de suite, la taille de la partie. Un fichier `blob:`, et un fichier dont l'adresse n'a pas d'extension quand le navigateur ne donne pas son `contentType`, ne sont pas reconnus comme des SVG : gardez le rapport du fichier, ou donnez une adresse en `.svg`. Un Firefox réglé pour résister au pistage par empreinte (`privacy.resistFingerprinting`), et une page dont la politique de sécurité refuse les images `data:`, gardent aussi le rapport du fichier.
- Un navigateur peut perdre le contenu de ses canvas, quand son processus graphique s'arrête et repart. Chaque apparence est alors redessinée toute seule : vous n'avez rien à écrire. C'est prouvé dans Chrome et dans Safari, pas dans Firefox, ni pour une perte quand la page est cachée. Pour l'entendre, la page garde un canvas d'un pixel, de la première apparence qui garde une copie jusqu'à la fin du jeu. Dans Safari, c'est un contexte WebGL : une page qui en ouvre trop peut le perdre : il est redemandé une fois, quand une nouvelle copie est faite.
- En développement, une couleur qui n'est ni `#rgb` ni `#rrggbb` lance `RENDERER:COLOR_INVALID`. Les autres erreurs sont dans [Erreurs](./errors.md).
