const paths = {
  more: "M4 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2M20 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2",
  aim: "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 2v5m0 10v5M2 12h5m10 0h5M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  undo: "M9 4 4 9l5 5M4 9h11a5 5 0 0 1 0 10h-4",
  redo: "m15 4 5 5-5 5m5-5H9a5 5 0 0 0 0 10h4",
  reset: "M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7",
  folder: "M3 19V5h6l2 3h10v3M3 19h16l3-8H6z",
  save: "M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8",
  export: "M12 16V3M7 8l5-5 5 5M4 14v6h16v-6",
  down: "m6 9 6 6 6-6",
  up: "m6 15 6-6 6 6",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  check: "M4 12l5 5L20 6",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M5 12h14m-7-7v14",
  keyboard: "M2 5h20v14H2zM6 9h.3m3.7 0h.3m3.7 0h.3m3.7 0h.3M6 12h.3m3.7 0h.3m3.7 0h.3m3.7 0h.3M8 15h8",
  room: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10",
  camera: "M3 7h5l2-3h5l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  lens: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 10a2 2 0 0 0-2 2",
  scene: "m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5",
  expand: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6",
  collapse: "M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6",
  focus: "M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  grid: "M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18",
  compare: "M12 2v20M8 5H3v14h5M16 5h5v14h-5",
  snapshot: "M6 16H3V3h14v3M8 8h13v13H8zM8 18l4-4 3 3 2-2 4 4M17 11.5h.1",
  movie: "M3 5h18v14H3zM7 5v14M17 5v14M3 10h4m-4 4h4m10-4h4m-4 4h4",
  move: "M2 12h20M12 2v20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3",
  rotate: "M8 6c-3 .9-5 3-5 5.5 0 3 4 5.5 9 5.5s9-2.5 9-5.5c0-2.9-3-5-7-5.5m2-3-3 3 3 3M12 13v8",
  ruler: "m2 16 14-14 6 6L8 22zM6 12l3 3m0-6 2 2m1-5 3 3",
  snap: "M4 4v9a8 8 0 1 0 16 0V4h-5v9a3 3 0 1 1-6 0V4zM4 8h5m6 0h5",
  copy: "M8 8h13v13H8zM4 16H3V3h13v1",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  power: "M12 2v9M6.5 5.5a9 9 0 1 0 11 0",
  model: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2",
  paper: "M3 4h18v3H3zM5 7v8q0 4-3 5h16q2-1 2-5V7",
  light:
    "M17 9a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1v1M4 9H2m20 0h-2M5 2l1.5 1.5M19 2l-1.5 1.5M12 14v7m-5 1 5-5 5 5",
  octa: "M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 3l8 18M3 8l18 8m0-8L3 16M16 3 8 21",
  softbox: "M5 3h14v18H5zM5 3l14 18M5 21 19 3",
  strip: "M8 2h8v20H8zM8 17h8",
  umbrella: "M2 12a10 10 0 0 1 20 0H2zm5 0q1-8 5-10 4 2 5 10m-5 0v8c0 3 4 3 4 0",
  flat: "m3 3 9 3 9-3v15l-9 3-9-3zM12 6v15",
  bounce: "M20 14a9 7-40 1 1-15-4 9 7-40 1 1 15 4M9 14l6-6M13 14l3-3",
  flag: "M5 22V3m0 1h15v12H5",
  photo: "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h.1",
  sheet: "M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h6",
  histogram: "M3 3v17h18M7 16v-5m4 5V6m4 10V8m4 8v-3",
  layout: "M2 4h20v16H2zM12 4v16",
  adjust: "M3 7h3m4 0h11M3 17h11m4 0h3M6 4h4v6H6zM14 14h4v6h-4z",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7z",
};
export function icon(name, size = 17) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, val] of Object.entries({
    viewBox: "0 0 24 24",
    width: size,
    height: size,
    "aria-hidden": "true",
    class: "icon",
  }))
    svg.setAttribute(key, val);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name] || paths.light);
  svg.append(path);
  return svg;
}
