import {
  setup,
  light,
  passive,
  presets,
  faces,
  builds,
  styles,
  outfits,
  axes,
  poses,
  sensors,
  frames,
  finishes,
  mods,
  grids,
  takesGrid,
  constrain,
  objects,
  isos,
  apertures,
  shutters,
  roleNames,
  at,
  face,
  dimensions,
  beamAngle,
  isSnoot,
  focusDistance,
  cameraFocus,
  minFocus,
  maxFocus,
  aimPoint,
  frame,
  rad,
} from "./setup.js";

import { validateSpace, walls, hasWindows, directions } from "./spaces.js";
import { clock } from "./weather.js";
import { fullReading } from "./emitters.js";
const limits = {
  x: [-140, 140],
  z: [-140, 160],
  y: [0, 30],
  height: [4.5, 7],
  tilt: [-90, 90],
  yaw: [-180, 180],
  roll: [-180, 180],
  open: [15, 180],
  lens: [12, 200],
  ev: [-5, 5],
  size: [12, 180],
  power: [0, 100],
  watts: [1, 2400],
  output: [0, 1e10],
  ws: [1, 2400],
  stops: [0, 10],
  kelvin: [2000, 10000],
  wb: [2000, 10000],
  offset: [-6, 6],
  width: [4, 32],
  length: [2, 32],
};
const enums = {
  face: Object.keys(faces),
  build: Object.keys(builds),
  hairstyle: Object.keys(styles),
  outfit: Object.keys(outfits),
  sensor: Object.keys(sensors),
  frame: ["", ...Object.keys(frames)],
  pose: Object.keys(poses),
  mode: ["flash", "led"],
  mod: Object.keys(mods),
  finish: Object.keys(finishes),
  grid: Object.keys(grids).map(Number),
  iso: isos,
  shutter: shutters,
  f: apertures,
};
function check(pass) {
  if (!pass) throw new Error("Invalid setup");
}
function parseObject(o, template) {
  const out = {};
  for (const key of Object.keys(template)) {
    const v =
      o[key] === undefined &&
      ([
        "height",
        "aim",
        "follow",
        "beam",
        "grid",
        "focus",
        "mono",
        "face",
        "build",
        "hairstyle",
        "outfit",
        "output",
      ].includes(key) ||
        (template.type === "paper" && ["x", "y", "z", "yaw", "visible"].includes(key)))
        ? template[key]
        : o[key];
    if (key === "aim") {
      check(v === null || (!o.track && typeof v === "object" && !Array.isArray(v)));
      out.aim = v === null ? null : parseObject(v, { x: 0, y: 0, z: 0 });
      continue;
    }
    if (key === "beam") check(v === 0 || (Number.isInteger(v) && v >= 10 && v <= 100));
    else if (key === "focus") check(v === 0 || (Number.isFinite(v) && v >= minFocus && v <= maxFocus));
    else if (key === "id") check(typeof v === "string" && /^[A-Za-z][A-Za-z0-9]{0,20}$/.test(v));
    else if (key === "type") check(v === template.type);
    else if (key === "name") check(typeof v === "string" && v.length > 0 && v.length <= 40);
    else if (enums[key]) check(enums[key].includes(v));
    else if (["color", "gel", "skin", "suit", "hair"].includes(key))
      check(typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v));
    else if (limits[key]) {
      check(Number.isFinite(v) && v >= limits[key][0] && v <= limits[key][1]);
      if (["lens", "stops"].includes(key)) check(Number.isInteger(v));
    } else check(typeof v === "boolean" && typeof template[key] === "boolean");
    out[key] = v;
  }
  return out;
}
export function loadSetup(text) {
  check(typeof text === "string" && text.length < 100000);
  const data = JSON.parse(text);
  check(data?.version === 1 && Object.hasOwn(presets, data.preset));
  check(typeof data.title === "string" && data.title.length <= 48);
  check(
    Array.isArray(data.gear) &&
      data.gear.length <= 24 &&
      data.gear.filter((o) => o.type === "light").length <= 12,
  );
  check(Number.isSafeInteger(data.next) && data.next >= 1 && data.next < 1e9);
  const s = setup(data.preset);
  s.room = validateSpace(data.room);
  s.next = data.next;
  s.title = data.title || s.title;
  for (const key of ["model", "paper", "camera"]) {
    s[key] = parseObject(data[key], s[key]);
    check(s[key].id === key);
  }
  s.gear = data.gear.map((o) => {
    check(["light", "flat", "bounce", "flag"].includes(o.type));
    check(!/^g\d+$/.test(o.id) || +o.id.slice(1) < s.next);
    if (o.type === "flat") check(["white", "black"].includes(o.finish));
    if (o.type === "light" && o.output) check(!mods[o.mod]?.gobo);
    const item = parseObject(o, o.type === "light" ? light() : passive(o.type));
    if (item.grid) check(takesGrid(item));
    return item;
  });
  check(new Set(objects(s).map((o) => o.id)).size === objects(s).length);
  if (data.model.height === undefined && s.camera.frame) frame(s, s.camera.frame);
  return constrain(s);
}
// Setups travel in the link itself, so nothing is uploaded.
const pipe = (blob, stream) => blob.stream().pipeThrough(stream);
export async function encodeSetup(s) {
  const bytes = new Uint8Array(
    await new Response(
      pipe(new Blob([JSON.stringify(s)]), new CompressionStream("deflate-raw")),
    ).arrayBuffer(),
  );
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export async function decodeSetup(code) {
  check(code.length < 100000);
  const bytes = Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const reader = pipe(new Blob([bytes]), new DecompressionStream("deflate-raw"))
    .pipeThrough(new TextDecoderStream())
    .getReader();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return loadSetup(text);
    text += value;
    if (text.length >= 100000) {
      reader.cancel();
      check(false);
    }
  }
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const fileName = (s) => s.title.replace(/[^\p{L}\p{N}._ -]/gu, "").trim() || "Setlight";
export const save = (s) =>
  download(new Blob([JSON.stringify(s, null, 2)], { type: "application/json" }), fileName(s) + ".setlight");
export function canvasBlob(canvas) {
  return new Promise((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Image export failed"))), "image/png"),
  );
}
export function sheet(s, photo) {
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  canvas.width = 1920;
  canvas.height = 1325 + 90 * s.gear.length;
  const text = (txt, x, y, px = 28, bold = 500, color = "#1d2025", width = 1790) => {
    ctx.font = bold + " " + px + "px system-ui";
    ctx.fillStyle = color;
    ctx.fillText(txt, x, y, width);
  };
  const line = (x, y, a, b, ink = "#d9dbe0", w = 2) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    ctx.strokeStyle = ink;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  const foot = (x) => +x.toFixed(2) + " ft",
    c = s.camera;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  text(s.title, 70, 95, 52, 650, "#151617", 1450);
  text("Setlight", 1640, 95, 44, 700);
  const fit = Math.min(660 / photo.width, 910 / photo.height);
  ctx.drawImage(
    photo,
    70 + (660 - photo.width * fit) / 2,
    160 + (910 - photo.height * fit) / 2,
    photo.width * fit,
    photo.height * fit,
  );
  const devices = [s.camera, s.model, ...s.gear];
  const ends = (p, r, width) => [-1, 1].map((sign) => p.clone().addScaledVector(r, (sign * width) / 2));
  const paper = s.paper.visible ? ends(at(s.paper), axes(s.paper).right, s.paper.width) : [];
  const panels = walls(s.room);
  const pts = [...devices, ...paper, ...panels.flatMap((w) => ends(w.center, w.right, w.width))];
  const xs = pts.map((o) => o.x),
    zs = pts.map((o) => o.z);
  const w = Math.max(3, ...xs.map(Math.abs)) + 2;
  const zmin = Math.min(0, ...zs) - 2,
    zmax = Math.max(10, ...zs) + 2;
  const k = Math.min(470 / w, 810 / (zmax - zmin)),
    x = (n) => 1300 + n * k,
    z = (n) => 200 + (n - zmin) * k;
  const step = k > 20 ? 1 : 5;
  for (let i = -Math.floor(w); i <= w; i += step) line(x(i), z(zmin), x(i), z(zmax), "#eef0f2");
  for (let i = Math.ceil(zmin); i <= zmax; i += step) line(x(-w), z(i), x(w), z(i), "#eef0f2");
  const stroke = ([a, b], color, width) => line(x(a.x), z(a.z), x(b.x), z(b.z), color, width);
  for (const panel of panels) {
    stroke(ends(panel.center, panel.right, panel.width), "#81848a", 5);
    for (const hole of panel.holes)
      stroke(ends(hole.position, panel.right, hole.width), hole.kind === "door" ? "#b97b41" : "#51afec", 9);
  }
  if (s.room) {
    const { width, length, height, time, clouds, facing, daylight } = s.room;
    const facts = [[width, length, height].map((v) => +v.toFixed(2)).join(" × ") + " ft"];
    if (hasWindows(s.room))
      facts.push(
        clock(time),
        clouds + "% cloud cover",
        daylight + "% daylight",
        "Back wall faces " + directions[facing].toLowerCase(),
      );
    text(facts.join("    "), 850, 150, 24, 500, "#1d2025", 1010);
  }
  if (paper.length) {
    stroke(paper, "#54565a", 10);
    text(
      "Backdrop  " + s.paper.color.toUpperCase(),
      Math.max(810, Math.min(1550, x(s.paper.x) - 134)),
      z(s.paper.z) - 18,
      22,
    );
  }
  devices.forEach((o, i) => {
    const a = x(o.x),
      b = z(o.z);
    const color =
      !o.enabled && i > 1
        ? "#aeb1b7"
        : ["#255499", "#151618"][i] || (o.type === "light" ? "#ab6600" : "#267058");
    if (o.type === "light" || o.type === "camera") {
      ctx.setLineDash([8, 7]);
      const target = aimPoint(s, o);
      line(a, b, x(target.x), z(target.z), color, 3);
      ctx.setLineDash([]);
    }
    if (o.type === "flat") {
      for (const side of [-1, 1]) {
        const theta = rad(o.yaw + (side * o.open) / 2);
        line(a, b, a + Math.sin(theta) * 3 * k, b + Math.cos(theta) * 3 * k, color, 6);
      }
    }
    ctx.beginPath();
    ctx.arc(a, b, 21, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.textAlign = "center";
    text(i === 0 ? "C" : i === 1 ? "M" : String(i - 1), a, b + 8, 22, 650, "white");
    ctx.textAlign = "left";
  });
  text("Grid  " + step + " ft     •     X right     •     Z from backdrop", 820, 1062, 22, 500, "#606366");
  text(
    [
      sensors[c.sensor][0],
      c.lens + " mm",
      "f/" + c.f,
      "1/" + c.shutter + " s",
      "ISO " + c.iso,
      c.wb + " K",
      c.ev + " EV",
      "Focus " + foot(cameraFocus(s)),
    ].join("    "),
    70,
    1142,
    30,
    650,
  );
  text(
    "C   " +
      foot(c.y) +
      " high, " +
      foot(at(c).distanceTo(face(s))) +
      " to face, pan " +
      Math.round(c.yaw) +
      "°, tilt " +
      Math.round(c.tilt) +
      "°, roll " +
      Math.round(c.roll) +
      "°     M   " +
      poses[s.model.pose] +
      ", " +
      Math.round(s.model.height * 12) +
      " in tall, " +
      foot(s.model.z) +
      " from paper, " +
      Math.round(s.model.yaw) +
      "°",
    70,
    1190,
  );
  s.gear.forEach((o, i) => {
    const y = 1260 + 90 * i;
    line(70, y - 42, 1850, y - 42);
    const mod = o.type === "light" ? dimensions(o) : null;
    const info = mod
      ? [
          mod.label +
            (beamAngle(o) ? " · " + beamAngle(o) + "°" : "") +
            (o.grid ? " · " + grids[o.grid] + " grid" : "") +
            (isSnoot(o) ? (o.focus ? " · Focus " : " · AF ") + foot(focusDistance(s, o)) : ""),
          Math.round(mod.width * 12) + " × " + Math.round(mod.height * 12) + " in",
          o.mode === "led"
            ? (o.output ? Math.round(fullReading(o)) + " lux at 1 m" : o.watts + " W") + " · " + o.power + "%"
            : (o.output ? "f/" + fullReading(o).toFixed(1) + " at 1 m ISO 100" : o.ws + " Ws") +
              " · 1/" +
              2 ** o.stops,
          o.kelvin + " K",
          o.gel,
        ].join("    ")
      : [
          roleNames[o.type],
          finishes[o.finish],
          o.type === "flat" ? o.open + "°" : o.type === "bounce" ? o.size + " in" : "",
        ].join("    ");
    text(i + 1 + "   " + o.name + (o.enabled ? "" : " (off)"), 70, y, 28, 650, "#1d2025", 400);
    text(info, 490, y, 28, 500, "#1d2025", 1310);
    text(
      "X " +
        foot(o.x) +
        "   Y " +
        foot(o.y) +
        "   Z " +
        foot(o.z) +
        "    •    Pan " +
        Math.round(o.yaw) +
        "°   Tilt " +
        Math.round(o.tilt) +
        "°   Roll " +
        Math.round(o.roll) +
        "°",
      490,
      y + 33,
      22,
      500,
      "#606366",
    );
  });
  text(
    "Lighting preview and output estimates. Verify exposure on set.",
    70,
    canvas.height - 22,
    20,
    500,
    "#606366",
  );
  return canvas;
}
