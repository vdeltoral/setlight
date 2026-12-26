import { Color, Mesh, PlaneGeometry } from "three";
import { Studio } from "../src/studio.js";
import { Photo } from "../src/photo.js";
import { MAT, surface } from "../src/engine.js";
import { setup, face, at, metre, constrain, passive, aimAt, V } from "../src/setup.js";
import { setFullReading } from "../src/emitters.js";
import { firstLight, roomExample } from "../src/examples.js";
import { weather } from "../src/weather.js";
import { loadFigure } from "../src/figure.js";

// Measure camera pixels as well as the CPU meter. Render an 18% matte
// card at the face with the same on-axis setup for both kinds of light.
window.checkLight = async () => {
  await loadFigure();
  const studio = new Studio(),
    photo = new Photo(document.createElement("canvas"), studio);
  const w = 192,
    h = 288;
  photo.resize(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  function render(s, batch = 3, card = false, offset = 0) {
    constrain(s);
    studio.set(s);
    photo.set(s);
    if (card) {
      studio.parts.get("model").visible = false;
      // Isolate incident light for comparison with the direct meter.
      for (const light of photo.lighting.sources) for (const paths of light.bounces) paths.length = 0;
    }
    photo.view.offset = offset;
    while (photo.engine.busy) photo.render(batch);
    ctx.drawImage(photo.canvas, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  }
  const s = setup("single"),
    lamp = s.gear[0],
    f = face(s);
  s.paper.visible = false;
  Object.assign(s.camera, { x: f.x, y: f.y, z: f.z + 2, offset: 0, iso: 100, f: 8, shutter: 125, wb: 5600 });
  Object.assign(lamp, { x: f.x, y: f.y, z: f.z + metre, power: 100, kelvin: 5600 });
  const card = new Mesh(new PlaneGeometry(3, 3), surface({ color: new Color().setScalar(0.18), spec: 0 }));
  card.position.copy(f);
  studio.scene.add(card);
  const centre = () => {
    const rgb = render(s, 4, true);
    const i = 4 * ((h / 2) * w + w / 2);
    return Array.from(rgb.slice(i, i + 3));
  };
  setFullReading(lamp, 20000);
  const continuous = centre();
  // The pixels and the meter must agree on what a grid holds back.
  lamp.grid = 40;
  setFullReading(lamp, 20000);
  const gridded = centre();
  lamp.grid = 0;
  setFullReading(lamp, 20000);
  s.camera.shutter = 250;
  const half = centre();
  s.camera.shutter = 2000;
  const deep = centre();
  Object.assign(lamp, { mode: "flash", stops: 0, output: 0 });
  setFullReading(lamp, 8);
  const flash = centre();
  s.camera.shutter = 60;
  const slow = centre();
  // Noon sun through the left windows, beside the glass. The card in the
  // photograph must match the reading, and the frame must shade it.
  const airy = roomExample("loft");
  airy.gear = [];
  Object.assign(airy.room, { time: 720, clouds: 0 });
  Object.assign(airy.model, { x: -12, z: 4 });
  const { direction, kelvin } = weather(airy.room);
  const sunlit = () => {
    const spot = face(constrain(airy));
    card.position.copy(spot);
    card.lookAt(spot.clone().add(direction));
    const eye = spot.clone().addScaledVector(direction, 2);
    Object.assign(airy.camera, { x: eye.x, y: eye.y, z: eye.z, frame: "", wb: kelvin });
    aimAt(airy.camera, spot);
    studio.set(airy);
    studio.parts.get("model").visible = false;
    photo.set(airy);
    const { sources } = photo.lighting,
      sun = sources.findIndex((l) => l.name === "Sun"),
      { aperture } = photo.lighting.readings()[sun];
    if (aperture) airy.camera.f = aperture;
    photo.set(airy);
    photo.lighting.sources.splice(0, sun);
    for (const paths of photo.lighting.sources[0].bounces) paths.length = 0;
    while (photo.engine.busy) photo.render(8);
    ctx.drawImage(photo.canvas, 0, 0);
    return Array.from(ctx.getImageData(w / 2, h / 2, 1, 1).data.slice(0, 3));
  };
  const sun = sunlit();
  airy.model.z += 3 - face(airy).z;
  const post = sunlit();
  studio.scene.remove(card);

  const portrait = setup();
  const a = render(portrait, 1),
    b = render(portrait, 7, false, 19);
  let delta = 0;
  for (let i = 0; i < a.length; i++) delta += Math.abs(a[i] - b[i]);
  const key = portrait.gear[0];
  key.mod = "square";
  portrait.paper.visible = false;
  portrait.gear = [key];
  const lit = render(portrait);
  for (const eye of photo.engine.reflections) eye.layers.disableAll();
  const matte = render(portrait);
  for (const eye of photo.engine.reflections) eye.layers.enable(0);
  const p = at(key).lerp(face(portrait), 0.45);
  const flag = passive("flag", "flag", "Flag", p.x, p.y, p.z, "black");
  Object.assign(flag, { yaw: key.yaw, tilt: key.tilt });
  portrait.gear = [key, flag];
  const blocked = render(portrait);
  for (const eye of photo.engine.reflections) eye.layers.disableAll();
  const flat = render(portrait);
  for (const eye of photo.engine.reflections) eye.layers.enable(0);
  // Light off the chest still reaches the face behind the flag. Count what the
  // eyes reflect apart from it.
  let peak = 0,
    ghost = 0,
    glint = 0;
  for (let y = 68; y < 100; y++)
    for (let x = 65; x < 127; x++) {
      const i = 4 * (y * w + x);
      peak = Math.max(peak, blocked[i], blocked[i + 1], blocked[i + 2]);
      ghost = Math.max(ghost, blocked[i + 1] - flat[i + 1]);
      glint = Math.max(glint, lit[i + 1] - matte[i + 1]);
    }
  // A softbox pointing straight down shades the eyes. The lit cheeks and
  // nose should still separate the whites, irises and pupils in both eyes.
  const overhead = setup();
  overhead.gear.length = 1;
  overhead.model.z = 5.67;
  Object.assign(overhead.camera, { x: 0.05, y: 4.94, z: 10.45, offset: -0.32, frame: "" });
  Object.assign(overhead.gear[0], { x: -0.23, y: 8.44, z: 5.62, tilt: -90, yaw: 65, track: false });
  const eyes = () => {
    ctx.drawImage(photo.canvas, 0, 0);
    const rgb = ctx.getImageData(0, 0, w, h).data;
    const position = new Float32Array(rgb.length),
      albedo = new Float32Array(rgb.length);
    photo.engine.renderer.readRenderTargetPixels(photo.view.g, 0, 0, w, h, position);
    photo.engine.renderer.readRenderTargetPixels(photo.view.g, 0, 0, w, h, albedo, undefined, 2);
    const samples = [
      [[], [], []],
      [[], [], []],
    ];
    for (let i = 0; i < position.length; i += 4) {
      if (position[i + 3] !== MAT.eye) continue;
      const x = (i / 4) % w,
        y = h - 1 - Math.floor(i / 4 / w);
      const part = albedo[i] < 0.01 ? 0 : albedo[i] > 0.36 ? 2 : 1;
      samples[x < w / 2 ? 0 : 1][part].push(rgb[4 * (y * w + x) + 1]);
    }
    return samples.map((eye) =>
      eye.map((values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]),
    );
  };
  studio.set(constrain(overhead));
  photo.set(overhead, true);
  photo.glide();
  const moving = eyes();
  render(overhead, 8);
  const finished = eyes();
  overhead.gear[0].enabled = false;
  render(overhead, 8);
  const unlit = eyes();
  // A close octabox makes any change in the sampling pattern visible across
  // the face. Alternate fast and slow frames, including brief pauses in a drag.
  const close = setup();
  close.gear.length = 1;
  Object.assign(close.model, { x: 0.05, z: 5.67 });
  Object.assign(close.camera, { x: 0.01, z: 10.23, frame: "" });
  Object.assign(close.gear[0], { x: -1.58, y: 6.24, z: 6.22 });
  aimAt(close.gear[0], V(0.26, 6.37, 6.21));
  const preview = (effort) => {
    studio.set(constrain(close));
    photo.set(close, true);
    photo.effort = effort;
    photo.glide(effort < 0.5 ? 50 : 16);
  };
  const cheek = () => {
    ctx.drawImage(photo.canvas, 0, 0);
    return ctx.getImageData(76, 48, 36, 74).data;
  };
  preview(1);
  const motion = {};
  for (const item of [close.camera, close.model, close.gear[0]]) {
    while (photo.engine.busy) photo.render(8);
    photo.prime();
    let previous = cheek(),
      worst = 0;
    for (const [i, effort] of [1, 0.75, 0.5, 0.25, 0.25, 1, 0.25].entries()) {
      item.x += 0.01;
      preview(effort);
      const current = cheek();
      let change = 0;
      for (let k = 1; k < current.length; k += 4) change += Math.abs(current[k] - previous[k]);
      worst = Math.max(worst, (4 * change) / current.length);
      previous = current;
      if (i === 4) photo.render(2);
    }
    motion[item.id] = worst;
  }
  // The canvas need not have the shape of the sensor. The preview must still
  // match the photograph, up to the edge of the frame. Leave out the shadow
  // inside the arm, which the preview only estimates.
  photo.resize(288, 180);
  const wide = firstLight({ gap: 10 });
  canvas.width = 288;
  canvas.height = 180;
  const columns = () => {
    ctx.drawImage(photo.canvas, 0, 0);
    const rgb = ctx.getImageData(0, 0, 288, 180).data;
    return Array.from({ length: 288 }, (_, x) =>
      Array.from({ length: 116 }, (_, y) => rgb[4 * (y * 288 + x) + 1]),
    );
  };
  studio.set(wide);
  photo.set(wide, true);
  while (photo.engine.busy) photo.render(8);
  const finish = columns();
  photo.set(wide, true);
  while (photo.view.primed < 128) photo.prime();
  photo.view.keep = 0;
  photo.repaint();
  const quick = columns();
  const edge = Math.max(
    ...quick.map((column, x) => column.reduce((sum, v, y) => sum + Math.abs(v - finish[x][y]), 0) / 116),
  );
  return {
    edge,
    continuous,
    sun,
    post,
    gridded,
    half,
    deep,
    flash,
    slow,
    peak,
    ghost,
    glint,
    moving,
    finished,
    unlit,
    motion,
    delta: delta / a.length,
  };
};
