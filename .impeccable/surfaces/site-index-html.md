---
version: 1
slug: "site-index-html"
primary_target: "site/index.html"
related_targets: ["site/site.css","site/site.js","src/preview.js"]
---

# Landing page

Mode: Persuade. Target: site/index.html.

## Direction contract

THESIS: Show what changes in a portrait when a photographer moves a light. Keep the editor and the photograph together from the first screen.

OWN-WORLD: Warm and cool light fall across the edges of a dim empty studio. Setlight's amber aperture, wide Archivo lettering, graphite controls and measured values sit in that light.

STORY: Try a two-light portrait, take it into the studio or choose a starting preset. Try a room preset, compare black and white clothing, check exposure and focus, compare shots, then carry the plan to the shoot.

FIRST VIEWPORT: Set the short headline and studio action between the two fixtures. Directly below, give the working studio, camera and lights most of the width. Moving a light changes the portrait in place. Stack the controls under both views on phones.

FORM: Code-led extension of the existing Setlight page. The requested creative software references and the photographer's choice of real studio controls set the direction.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Images

The empty studio backdrop comes from Imagegen. Its prompt is in `site/img/backdrop.webp.json`. The other images come from `tools/site.mjs`. The preview and social jobs capture the live two-light setup. The stills job renders the presets, aperture pair and exposure comparison. The screens job captures the editor, shots and setup sheet. The hero job supplies the 21 angles for the closing portrait in both orientations. The brand job renders the aperture icon. The examples job renders all four rooms and the three model comparisons. The readme job captures the full editor with the loft preset.
