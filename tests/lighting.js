import { Color, Mesh, PlaneGeometry } from "three";
import { Studio } from "../src/studio.js";
import { Photo } from "../src/photo.js";
import { surface } from "../src/engine.js";
import { setup, face, at, metre, constrain, passive } from "../src/setup.js";
import { setFullReading } from "../src/emitters.js";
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
  let peak = 0,
    glint = 0;
  for (let y = 68; y < 100; y++)
    for (let x = 65; x < 127; x++) {
      const i = 4 * (y * w + x);
      peak = Math.max(peak, blocked[i], blocked[i + 1], blocked[i + 2]);
      glint = Math.max(glint, lit[i + 1] - matte[i + 1]);
    }
  return { continuous, gridded, half, deep, flash, slow, peak, glint, delta: delta / a.length };
};
