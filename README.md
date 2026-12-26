# Setlight

[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-3974ad)](LICENSE)
[![Requires WebGL 2](https://img.shields.io/badge/requires-WebGL_2-f2c14e)](#run-it-on-a-computer)

Setlight is a free, open source 3D lighting studio for portrait photographers. Move a softbox, change the lens or put a window in a wall. The camera view shows how each change affects the portrait.

[Open the web studio](https://setlight.pages.dev/studio/) · [Get the standalone app](https://github.com/vdeltoral/setlight/blob/main/index.html) · [Read the studio guide](GUIDE.md)

[![Warm & cool portrait with the softbox selected, its settings visible and a blue rim light behind the model](assets/studio.webp)](https://setlight.pages.dev/studio/#preset=warm)

## Run it on a computer

1. Open [index.html on GitHub](https://github.com/vdeltoral/setlight/blob/main/index.html). Select **Download raw file** in the toolbar.
2. Keep the downloaded file in a permanent folder. Double-click it to open Setlight in a browser.

That one file contains the studio, model and lighting presets. It works offline. No installer, account or server is required.

Setlight needs WebGL 2 and hardware acceleration. The browser tests run in Chrome on macOS. If the studio cannot start, check the browser’s graphics settings and reload.

## Try a portrait

1. Choose **Soft portrait**. Press **B** to keep a reference image.
2. Drag the key light to one side of the model. Watch the shadow under the nose. Move the divider across the portrait to compare the two versions.
3. Open **My Studio** and choose **Airy Studio**. Turn off the lights to see daylight through the windows on the left and back walls. Set **Cloud cover** to 0% and **Time of day** to 5 PM for low sun behind the model.
4. Select **Model**. Try a different face, body type or hairstyle. Compare the same setup with black and white clothing.
5. Choose **Export → Setup sheet** for a floor plan, equipment positions and camera settings to take to the shoot.

Choose **Meter at 1 m** on a light to enter measured lux or a flash f-number at ISO 100. The simulation estimates beam patterns and reflected light. Check exposure on set with a meter or a test shot.

## Where work is saved

| Action | What it keeps |
| --- | --- |
| **My Studio → Save** | A named room and backdrop in this browser. Reuse them with another lighting preset. |
| **Save** in the top toolbar | A portable `.setlight` file with the room, backdrop, model, camera and gear. **Open** restores it. |
| **Save shot** or **N** | A portrait and its editable setup in the browser, up to 40 shots. |
| **Export** | A portrait image, a setup sheet or a link containing the setup. |

Setlight autosaves the last setup in browser storage when available. The downloaded app and the website have separate storage. Save a setup file before moving the app, changing browsers or clearing browser data. There is no cloud backup.

## Work on the code

The standalone download needs no build tools. To change the source, use Node.js 24 and pnpm 12.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

Open [the local site](http://127.0.0.1:5190/) or [the local studio](http://127.0.0.1:5190/studio/). Refresh after edits. The build writes the standalone app to `index.html` and the website to `dist/`. Edit the source in `src/` or `site/`, then rebuild.

```sh
pnpm test
pnpm test:browser
```

The browser tests use an installed copy of Chrome. After changing the renderer or a preset, run `pnpm thumbnails` and rebuild. Run `pnpm images` to render the website images with Chrome and `cwebp`.

## License

Copyright © 2026 Vincent Del Toral. Setlight is free software under the [GNU General Public License, version 3 only](LICENSE). It comes without warranty.

## Credits

The figure starts with the MakeHuman base mesh (CC0). The compiled mesh is included. Three.js powers the 3D views and includes its MIT license. The website uses Archivo under the SIL Open Font License. The empty studio background was generated with Imagegen. Setlight renders the sample portraits and rooms.
