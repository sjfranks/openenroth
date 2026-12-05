# OpenEnroth for the web

A TypeScript port of OpenEnroth that runs in mobile browsers, in both portrait and landscape. It reads the data
files of the player's own copy of Might and Magic VII. Nothing from the game ships with it.

## What's ported

* `Library/Lod`: the LOD reader, for MM6, MM7 and MM8 LODs.
* `Library/LodFormats`: compressed data, compressed pseudo images, images, palettes, sprites and fonts.
* `Library/Image/Pcx`: the 8-bit and 24-bit PCX decoder.
* `Engine/Resources/ResourceManager`: icons, bitmaps, sprites, palettes, fonts and event data.
* `Library/Snd`: the SND reader, and UI sounds from `dsounds.bin` played through Web Audio.
* `GUI/UI/UIMainMenu` and `GUI/UI/UICredits`: the main menu and the credits.
* Outdoor maps: the `.odm` loader, the tile table, terrain heights, collisions with models and decorations, and a
  WebGL2 renderer for the sky, terrain, models, animated water and decoration sprites. New Game drops the party where vanilla does
  in `out01.odm`, and the map picker in the toolbar switches between maps.
* Monsters and peasants from the map's `.ddm` in games.lod, drawn with their sprites from `dmonlist.bin`. They
  play their current animation in place, as the AI is not ported.
* The game frame around the 3D view, with the status bar, the minimap and the compass.
* Travel at map edges: `getTravelDestination`, the travel panel and the arrival start points. Map names come from
  `mapstats.txt` and the panel's text from `global.txt`. Travel time is not spent yet, as there is no party.

Party creation, the party portraits, save loading, indoor maps, actor AI and combat, monster spawn points,
lighting, seasonal tile changes and the rest of the engine are not ported yet. The asset viewer, behind the Assets
button, shows any image entry of the picked LODs.

## Touch controls

Touches on the game surface follow the Android port, where `SdlEventLoop::dispatchTouchFingerEvent` turns a finger
into the left mouse button. Only the first finger drives the cursor. A finger held still for half a second becomes a
right click, since a phone has no right button and the game shows its info popups on one. A finger dragged across
the 3D view turns and tilts it, following OpenEnroth's mouse look.

The movement pad sends the actions of the arrow keys, and the buttons next to it send the actions from the keyboard
section of `GameConfig.h`. More of them are behind the More button. On desktop the default keyboard bindings work
too.

In portrait the game takes the full width at the top and the controls sit below it. In landscape the controls sit
on either side of the game. When the sides are too narrow for them, as on a 4:3 tablet, they overlay the bottom
corners of the game.

## Building

```
$ npm install
$ npm run build      # Bundles into dist/.
$ npm run serve      # Builds and serves dist/ on port 8080.
$ npm run typecheck
$ npm test
```

On the phone, open the page and pick the game folder, the one that holds `data/`. Browsers that can't pick folders
can pick `icons.lod`, `bitmaps.lod`, `events.lod`, `sprites.lod`, `games.lod` and `audio.snd` instead.
