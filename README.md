# Setlight

Open `index.html` in a browser with WebGL 2 and hardware acceleration. The page includes the 3D model, previews and renderer. It works offline. Chrome on macOS is the tested browser.

## First setup

1. Choose **Soft portrait**. Press **B** to capture the camera image.
2. Drag the key light closer to the model. Use **Shift** to raise or lower it. The camera keeps the exposure fixed.
3. Move the divider across the photo to compare shadows. Press **C** to hide or show the divider. Press **B** again to clear the reference.
4. Select **Camera** in the scene list. Set the sensor and focal length, then choose a crop. The camera moves to frame the model. Changing only the focal length keeps the camera in place.
5. Use **Save** for an editable setup. **Export** produces a camera image or a setup sheet with a floor plan, distances and equipment settings.

The last setup autosaves in browser storage when available. Save a setup file before switching browsers, moving the app or clearing browser data. Undo history lasts for the session. Reset restores the selected preset and can be undone.

## Studio controls

| Action | Mac shortcut |
| --- | --- |
| Move across the floor | Drag the white four-way handle |
| Move along an axis | Drag an X, Y or Z handle |
| Adjust height | Shift + drag |
| Rotate | Option + drag, or R and a rotation ring |
| Fine adjustment | Shift + drag a dial |
| Context menu | Right-click, or Shift + F10 on a focused control |
| Aim a light or camera | Drag its target, or press D for the target axes |
| Change focal length | Drag a blue corner or press − or + with the camera selected |
| Change beam angle | Drag an amber square on a hard light or gobo |
| Cancel a drag | Esc |
| Return to move | G, or Esc when you have finished dragging |
| Snap to 3 inches or 5 degrees | Command + drag |
| Orbit, pan, zoom | Drag empty space, right-drag, scroll |
| Frame the selected object | F |
| Switch perspective, top, side | 1, 2, 3 |
| Add, duplicate, remove | A, Shift + D, Delete |
| Undo | Control + Command + Z or Command + Z |
| Redo | Command + Shift + Z |
| Camera grid | T |
| Show all shortcuts | ? |

Drag the white four-way handle to move the selected object. After you aim a light, you can drag its head or stand directly. The amber crosshair stays at the point you set. Click the light in the scene list to return to **Move** and show its XYZ axes.

The studio shows **Pan**, **Tilt** and **Roll** together. The camera adds **Zoom**. Hard lights and gobos add **Beam**. Drag a ring to set the angle, or drag across its center to change the current value. On short screens, drag the numbers below the studio. Arrow keys adjust a focused control. Escape cancels a drag.

Right-click an object for its actions. Right-click the floor to add equipment at that point or aim the selection there. Right-drag pans the view. The scene list, presets, camera preview and top toolbar have their own menus. Use the three dots on the tool strip to open object actions on a touch screen.

Choose **Transform** for numeric placement. X runs across the backdrop, Y is height, and Z runs from the paper toward the camera. The light pivots at the center of its emitting surface. **Stand offset** moves the support sideways for an overhead light.

### Aim and zoom

Drag the blue camera target or the amber light target in the studio. The target moves across the viewing plane. Hold **Shift** to change only its height. Choose **Aim** to move the target along one axis or click a point on the model, a panel, the floor or the backdrop. The arrow keys move the target in Aim mode. Shift with the up or down arrow changes height.

The XYZ readout beside the target shows its coordinates in the studio. Click the readout to edit the **Target** fields in **Transform**. The target stays fixed when the camera or light moves. Use **Track model** or **Aim at face** to follow the model again. Setting pan or tilt manually releases the target. Roll preserves the direction.

Drag a blue frame corner inward for a longer lens or outward for a wider shot. On a standard reflector or gobo, drag an amber square to change the beam angle from 10° to 100°. The dashed outline shows the beam at the target distance. Use **Size** for a softbox.

The model defaults to 5′10″. **Standing height** in the Model panel applies to every pose. The camera footer shows the straight-line distance to the model’s face. The camera panel lists camera height separately.

The default frame is 36 × 24 mm. Equivalent lenses match the diagonal angle of view. The framing differs slightly between 3:2 and 4:3 sensors. Full-body framing uses the model silhouette, including seated poses.

### Optical snoot

Choose **Window blinds** or add an **Optical snoot**. The slit, blinds and circle gobos share a focus ring. **Autofocus** places the sharpest part of the projection at the depth of the model’s face. Turn the focus ring or enter a distance to switch to manual focus. Turn **Autofocus** back on to follow the model.

For a quick comparison, capture a reference with **B** in **Window blinds**, then set focus to 3 ft (0.91 m). The projected stripes soften. The camera keeps the portrait sharp. **Beam angle** changes the size of the projection. The amount of blur depends on the distance to the surface and the aperture of the simulated projector.

## Reading the preview

The studio view uses work lights. Judge exposure in the camera view. While you adjust a light or reflector, the preview blends recent lighting samples to keep shadows steady. When you stop, the renderer finishes 128 samples at the new position. Let the yellow bar finish before capturing a comparison. Exports always use a fresh render.

The renderer samples both wings of a V-flat, the reflector, the floor and the paper. It supports up to 12 lights and 24 total pieces of gear.

Continuous sources use input watts and a dimmer percentage. Flash uses watt-seconds at full power and a fractional setting. Shutter time affects continuous light. ISO, aperture and EV compensation affect both types. The histogram samples the displayed image. Direct light readings show relative stops at the face, with the strongest source at 0 EV. Each reading uses a virtual receptor aimed at that light and excludes bounce.

Fixture efficiency, temperature, gels and reflections are approximations. Confirm exposure with a meter or a test shot. The renderer uses a pinhole camera. Aperture changes exposure without simulating depth of field. Flash sync, lens distortion, exact manufacturer output and collisions between pieces of gear are outside the model.

## Development

Use Node 24 through fnm and pnpm 12. The committed HTML is the browser build. Edit the source and rebuild it before committing.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm test:browser
```

`pnpm dev` watches the source and serves only the built page on the loopback interface at port 5190. Refresh after an edit. The browser suite uses a temporary Chrome profile and checks both disk and HTTP loading. Run `pnpm thumbnails` after changing a preset or the renderer, then rebuild. The previews come from the same renderer as the camera view.

## Assets

The figure uses the MakeHuman base mesh (CC0), posed and converted by the included figure tool. The compiled mesh is included, so the app builds without MakeHuman. The bundled Three.js code includes its MIT license.
