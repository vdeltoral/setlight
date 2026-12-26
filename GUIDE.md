# Setlight studio guide

## First setup

1. Choose **Soft portrait**. Press **B** to capture the camera image.
2. Drag the key light closer to the model. Use **Shift** to raise or lower it. The camera keeps the exposure fixed. **Auto exposure** in the Camera panel sets it again.
3. Move the divider across the photo to compare shadows. Press **C** to hide or show the divider. Press **B** again to clear the reference.
4. Select **Camera** in the scene list. Set the sensor and focal length, then choose a crop. The camera moves to frame the model. Changing only the focal length keeps the camera in place.
5. Use **Save** for an editable setup. **Export** produces a camera image or a setup sheet with a floor plan, distances and equipment settings.

The last setup autosaves in browser storage when available. Save a setup file before switching browsers, moving the app or clearing browser data. Undo history lasts for the session. Reset restores the selected preset and can be undone.

## My Studio

Open **My Studio** next to **Add**. **Open set** has no walls. Choose **Home studio**, **Airy Studio**, **White studio** or **Blackout studio** to start with a room. Airy Studio has windows on the left and back walls.

1. Set width, length and ceiling height. The **ft** or **m** button below the studio switches units.
2. Select a wall and its finish. The sections run from left to right when facing that wall from inside the room.
3. Select a section. Choose a solid wall, small window, standard window, floor-to-ceiling window or closed door. Small and standard windows have three height settings. Reducing the number of sections removes sections from the right. Undo restores them.
4. Set the weather in a room with windows:
   - **Time of day** moves the sun. Type a time such as `4:30 pm` or `16:30`, or drag the slider.
   - **Cloud cover** runs from a clear sky at 0% to a fully overcast sky at 100%. Clouds dim the sun and spread its light across the sky.
   - **Back wall faces** turns the room. The sun shines in only through windows that face it.
   - **Daylight** sets how much light the glass lets through. Lower it for shades or window film. Closed doors let no light through.
5. Turn **Backdrop** on or off. Select it in the scene to move or rotate the paper, raise the roll or change its color.
6. Use **Save** in My Studio to keep the room and backdrop. Pick a saved studio to use it with the lights already in the scene. The **Save** button at the top of the app downloads the whole setup.

The outside walls facing the studio view disappear as the view rotates. The camera still sees them. Room limits apply to object positions. A large modifier can extend through a wall.

## Model

Choose **Model** in the scene. Face shape, body type, hairstyle and outfit can change independently. The skin, hair and clothing swatches also accept hex colors. For a comparison, capture the model wearing black with **B**, change the clothing to white and move the divider across the photograph.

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
| Save a shot | N |
| Solo the selected light | S |
| Mirror the setup | M |
| False color, clipping, off | E |
| Camera grid | T |
| Show all shortcuts | ? |

Drag the white four-way handle to move the selected object. Lights float in the studio. After you aim a light, you can drag its head directly. A light keeps its pan and tilt when you move it. Tick **Stay on target when moved** in the light settings to turn it toward the amber crosshair instead. Click the light in the scene list to return to **Move** and show its XYZ axes.

The studio shows **Pan**, **Tilt** and **Roll** together. The camera adds **Zoom**. Hard lights and gobos add **Beam**. Drag a ring to set the angle, or drag across its center to change the current value. On short screens, drag the numbers below the studio. Arrow keys adjust a focused control. Escape cancels a drag.

Right-click an object for its actions. Right-click the floor to add equipment at that point or aim the selection there. Right-drag pans the view. The scene list, presets, camera preview and top toolbar have their own menus. Use the three dots on the tool strip to open object actions on a touch screen.

Choose **Transform** for numeric placement. X runs left to right, Y measures height, and Z runs from the back wall toward the front. Moving the backdrop does not move the origin. The light pivots at the center of its emitting surface.

### Aim and zoom

Drag the blue camera target or the amber light target in the studio. The target moves across the viewing plane. Hold **Shift** to change only its height. Choose **Aim** to move the target along one axis or click a point on the model, a panel, the floor or the backdrop. The arrow keys move the target in Aim mode. Shift with the up or down arrow changes height.

The XYZ readout beside the target shows its coordinates in the studio. Click the readout to edit the **Target** fields in **Transform**. The camera stays on its target when it moves. A light does this only with **Stay on target when moved** ticked. **Side angle** swings the light around the face and turns it by the same amount. Use **Track model** or **Aim at face** to follow the model again. Setting pan or tilt manually releases the target. Roll preserves the direction.

Drag a blue frame corner inward for a longer lens or outward for a wider shot. On a standard reflector or gobo, drag an amber square to change the beam angle from 10° to 100°. The dashed outline shows the beam at the target distance. Use **Size** for a softbox.

The model defaults to 5′10″. **Standing height** in the Model panel applies to every pose. The camera footer shows the straight-line distance to the model’s face. The camera panel lists camera height separately.

The default frame is 36 × 24 mm. Equivalent lenses match the diagonal angle of view. The framing differs slightly between 3:2 and 4:3 sensors. Full-body framing uses the model silhouette, including seated poses.

### Grid

Octaboxes, softboxes and stripboxes take a fabric **Grid** of 20°, 30°, 40° or 50°. A grid keeps the light off the backdrop and out of the lens. A small box keeps nearly all its brightness on the axis. A large box close to the model loses more, because the light from its edges arrives at an angle. The rating is the full angle between the points where half of the light gets through. Manufacturers rate grids in different ways, so a real 40° grid can be wider or narrower.

### Optical snoot

Choose **Window blinds** or add an **Optical snoot**. The slit, blinds and circle gobos share a focus ring. **Autofocus** places the sharpest part of the projection at the depth of the model’s face. Turn the focus ring or enter a distance to switch to manual focus. Turn **Autofocus** back on to follow the model.

For a quick comparison, capture a reference with **B** in **Window blinds**, then set focus to 3 ft (0.91 m). The projected stripes soften. The camera keeps the portrait sharp. **Beam angle** changes the size of the projection. The amount of blur depends on the distance to the surface and the aperture of the simulated projector.

## Match a light to a meter reading

**Rated** estimates output from watts for continuous lights and watt-seconds for strobes. Two fixtures with the same rating can give different readings. If you have the fixture and modifier, measure them together.

1. Select the light. Choose **Continuous** or **Strobe**, then match the modifier, size and beam angle to your setup.
2. Run the real light at full power with the modifier in place and no gel. Turn off other lights and minimize reflected light. Put a flat incident receptor on the beam axis, 1 m from the front of the modifier. Point it at the center of the light.
3. Choose **Meter at 1 m**. Replace the estimate with the measured lux for continuous light or the flash f-number at ISO 100. For f/8, enter **8**.
4. Set the dimmer or flash power for the shot. Add any gel after you enter the reading.

Changing the size, grid or beam angle recalculates the reading from the same total output. Measure again for the new setting. Changing the modifier, switching source type or choosing **Rated** clears the measurement. Optical snoots use rated power only.

Open **Histogram and light meter** to compare direct light at the face. Each row gives the f-stop for that source alone at the camera’s ISO and shutter speed. The strongest source reads 0 EV. A light at −2 EV delivers one quarter as much direct exposure. The virtual flat receptor faces each source in turn. These readings exclude bounce, white balance and exposure compensation.

**Auto exposure** uses a separate estimate. It faces the camera and includes reflected light. The histogram measures the finished image, including white balance and exposure compensation. It ignores overlays.

## Shots, links and overlays

**Save shot** keeps the photograph with its whole setup, up to 40 of them, in browser storage. Click a shot to restore it, or open its menu to compare, rename or delete it.

**Export > Copy link** puts the setup in the address after `#`, so it is never sent to the server. Opening a link leaves the autosaved setup in place until the first edit.

The **Overlays** menu has the composition grid, false color and a clipping warning. Exports and shots ignore them.

## Reading the preview

The studio view uses work lights. Judge exposure in the camera view. While you adjust something, the preview uses a faster estimate of the light, so shadows can look slightly softer or harder than in the finished picture. When you stop, the renderer finishes 128 samples at the new position. Let the yellow bar finish before capturing a comparison. Exports always use a fresh render.

Setlight supports up to 12 lights and 24 pieces of gear in total. Light bounces between the walls, ceiling, floor, paper, V-flats and reflectors until they absorb it. A white room fills the shadows and a black room keeps them. The model's skin and clothing also reflect light onto each other.

Softboxes and umbrellas are brightest in the center. A beauty dish has a dark plate in the middle, which shows in the catchlights. Skin scatters light below its surface, which softens and warms the edge of a shadow. Hair reflects light along its strands.

The photograph uses a tone curve similar to a camera's standard profile. An 18% gray card at the metered exposure stays at 18%. White clips about 3.6 stops above it, and shadows keep detail for about five stops below.

Daylight follows an equinox at 40° north. The sun rises at 6 AM, sets at 6 PM and stands 50° high at noon. Published averages for solar height and cloud cover set the brightness of the sun and sky (Kasten and Czeplak, 1980). A low sun is dimmer and warmer. An overcast sky is brightest overhead, and a clear one is bluer. Real weather can differ by a stop or more, so meter on the day. Setlight does not model other seasons or latitudes, rain, or buildings and trees outside.

Shutter time affects continuous light and daylight. The camera assumes it captures the whole flash. ISO, aperture and EV compensation affect all sources. Depth of field uses a thin lens.

Rated output assumes 150 lm/W for continuous lights and 22.5 lm·s/Ws for strobes before modifier losses. The flat meter uses a calibration constant of 250. A reading at 1 m sets output at one point. Beam patterns, the brightness across a modifier, dimmer response, skin, hair, gels and reflected color remain estimates. Setlight does not model flash sync, lens transmission or spectral response. Check exposure and color on set with a meter and a test shot.
