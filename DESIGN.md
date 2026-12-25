---
name: "Setlight"
description: "Studio and camera controls for a portrait lighting simulator."
colors:
  key: "#f2c14e"
  active: "#483c24"
  x: "#f77971"
  y: "#78dc9c"
  z: "#72baff"
  bg: "#161719"
  panel: "#222326"
  bar: "#1d1e21"
  well: "#191a1d"
  raised: "#303135"
  hover: "#3a3c42"
  stroke: "#414248"
  line: "#37383d"
  text: "#eeeef0"
  muted: "#acafb7"
typography:
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 620
    lineHeight: 1.4
  heading:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 610
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  button:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.4
  value:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 510
    lineHeight: 1.4
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "11.5px"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  field: "5px"
  button: "6px"
  segment: "7px"
  popup: "9px"
spacing:
  inset: "3px"
  tight: "4px"
  compact: "6px"
  gap: "8px"
  control: "10px"
  row: "12px"
  section: "15px"
  inspector: "16px"
components:
  button:
    backgroundColor: "{colors.raised}"
    textColor: "#e1e2e6"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "0 10px"
  button-hover:
    backgroundColor: "{colors.hover}"
    textColor: "#fff"
  button-pressed:
    backgroundColor: "{colors.active}"
    textColor: "{colors.key}"
  button-primary:
    backgroundColor: "{colors.key}"
    textColor: "#211903"
    rounded: "{rounded.button}"
    padding: "0 10px"
  button-primary-hover:
    backgroundColor: "#ffcf64"
    textColor: "#15130d"
  button-disabled:
    backgroundColor: "#292a2e"
    textColor: "#81848b"
  segment:
    backgroundColor: "{colors.well}"
    rounded: "{rounded.segment}"
    padding: "{spacing.inset}"
  segment-option:
    backgroundColor: "{colors.bar}"
    textColor: "{colors.muted}"
    rounded: "{rounded.field}"
    padding: "0 4px"
    typography: "{typography.label}"
  segment-selected:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.text}"
  number:
    backgroundColor: "{colors.well}"
    textColor: "{colors.muted}"
    rounded: "{rounded.field}"
    padding: "0 7px"
  number-input:
    textColor: "#f1f2f5"
    typography: "{typography.value}"
    width: "49px"
  scene-object:
    backgroundColor: "#2b2c30"
    height: "33px"
    padding: "0 10px"
    rounded: "{rounded.button}"
  scene-object-selected:
    backgroundColor: "#473c28"
    textColor: "#ffda80"
  slider:
    height: "18px"
    width: "100%"
  popup:
    backgroundColor: "#2b2d31"
    textColor: "{colors.text}"
    rounded: "{rounded.popup}"
  preset:
    backgroundColor: "{colors.well}"
    textColor: "#c6c8cf"
    rounded: "{rounded.button}"
    typography: "{typography.caption}"
---

# Design System: Setlight

## Overview

**Creative North Star: "The dim studio"**

A photographer can move a light in Studio and watch its shadow change in Camera. Both views share a dark gray surround so the photographer can judge the color of the portrait.

The Scene list identifies the selected object. Its settings stay next to the views, with the value and unit beside each adjustment.

**Key Characteristics:**

- Amber marks active tools and selected equipment.
- The same axis colors appear in Studio and Transform.
- Scene objects and inspector fields scroll independently.

## Colors

### Primary

Amber fills Add and Export. Active tools use amber text on brown. A thin amber line traces the selected light and its beam.

### Secondary

Coral marks X, green marks Y and blue marks Z.

**The Axis Rule.** Match X, Y and Z to their handles in Studio. Keep the letters visible with the colors.

### Neutral

Graphite panels sit above darker toolbars and recessed fields. Use off-white for values and muted gray for units and secondary details.

## Typography

Use the system sans serif with tabular figures. Use 14px for the selected object's name and 13px for section headings. Buttons and values use 12.5px. Segments use 12px and preset captions use 11.5px.

**The Readout Rule.** Right-align numeric fields and keep the unit outside the editable value.

## Layout

Studio and Camera share the space left of the inspector (23vw, bounded by 314px and 374px). Keep the portrait centered at its camera aspect ratio. A horizontal preset strip runs below both views.

- At 1200px or narrower, the sidebar shrinks to 302px.
- At 970px or narrower, switch between Studio and Camera above the view. Studio keeps the photograph in a narrow column beside it. The sidebar takes 296px.
- At 720px or narrower, stack the inspector below the view. Scroll the Scene list horizontally. Move Presets and Shots into the view selector.
- In landscape up to 560px high, keep the inspector beside the view from 550px wide. Use the Presets menu up to 970px wide.

## Elevation & Depth

Single-pixel dividers separate fixed panels. Menus and dialogs cast a broad shadow. Smaller shadows keep slider thumbs and the comparison divider visible.

## Shapes

Keep panel edges square. Round fields (5px) and buttons (6px). Joined toolbar buttons share a border and round only the outer corners. Use outline SVG icons with rounded strokes.

## Components

- Buttons brighten on hover. Keyboard focus adds an amber outline (2px) with a 1px gap. Disable Compare until a reference exists.
- In Scene, keep the power switch separate from selection. Strike through the name when the object is off.
- Inspector segments use a lighter gray fill for the selected option. Separate groups of fields with a thin line.
- Pair inspector sliders with numeric fields. Temperature and white balance use an orange-to-blue track. Other tracks fill with amber.
- Preset buttons show a cropped preview above the name. Outline the selected preview and caption together.
- The strip below the views switches between Presets and Shots. Both use the same tile.
- Drag an inspector label sideways to change its value. Double-click a slider for its default.
- Menus open beside the trigger. Escape returns focus to it. Disable transitions and animations when reduced motion is requested.

## Landing page

The landing page at `/` uses the same graphite and amber with Archivo, set wide for headings and at normal width for text. An image of an empty studio frames the live two-light preview. Setlight renders both the studio and the portrait. The key light moves once on entry unless the visitor prefers reduced motion. The views stay side by side, with the lighting controls below them at 960px and narrower. The closing portrait uses the studio renderer for the key light, backdrop gap and black V-flat. Without WebGL, the key light moves through 21 pre-rendered views.

## Do's and Don'ts

- Do keep Add beside Scene and the exposure controls under Camera.
- Do show a check mark on the selected color swatch.
- Don't tint the camera surround to match the backdrop.
- Don't scroll the toolbars with the inspector fields.
