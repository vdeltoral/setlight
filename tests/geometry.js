import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import {
  setup,
  presets,
  at,
  axes,
  frame,
  sensors,
  poses,
  optics,
  pose,
  rotate,
  mods,
  constrain,
  V,
  add,
  History,
  energy,
  clearance,
  face,
} from "../src/setup.js";
import { POSES } from "../src/figure.js";
import { Studio } from "../src/studio.js";
import { loadSetup } from "../src/files.js";
import { illuminate } from "../src/light.js";

function camera(c) {
  const { aspect, fov } = optics(c);
  const cam = new PerspectiveCamera(fov, aspect, 0.075, 450);
  cam.position.copy(at(c));
  cam.up.copy(axes(c).up);
  cam.lookAt(at(c).add(axes(c).forward));
  cam.updateMatrixWorld();
  return cam;
}
test("Every stock setup round trips and points the camera at the model", () => {
  for (const key of Object.keys(presets)) {
    const s = setup(key);
    assert.deepEqual(loadSetup(JSON.stringify(s)), s);
    assert.ok(Math.abs(face(s).project(camera(s.camera)).x) < 0.01);
  }
});
test("Full length fits every pose on every sensor, including the nearest foot", () => {
  const s = setup(),
    c = s.camera;
  for (const p of Object.keys(poses)) {
    pose(s, p);
    for (const sensor of Object.keys(sensors))
      for (const lens of [12, 200])
        for (const landscape of [true, false]) {
          Object.assign(c, { sensor, lens, landscape });
          frame(s, "full");
          const cam = camera(c),
            v = V(),
            q = rotate(s.model),
            base = at(s.model);
          const points = POSES[p].whole.attributes.position;
          let extent = 0;
          for (let i = 0; i < points.count; i++) {
            v.fromBufferAttribute(points, i).applyQuaternion(q).add(base).project(cam);
            extent = Math.max(extent, Math.abs(v.x), Math.abs(v.y));
          }
          assert.ok(extent <= 0.901 && extent > 0.865, [sensor, lens, p, extent].join(" "));
        }
  }
});
test("Equivalent focal lengths use the sensor diagonal and preserve aspect", () => {
  const c = setup().camera;
  assert.equal(optics(c).crop, 1);
  assert.ok(Math.abs(optics({ ...c, sensor: "mft" }).crop - 2) < 0.005);
  assert.ok(Math.abs(optics({ ...c, sensor: "canon" }).crop - 1.61) < 0.01);
  assert.ok(Math.abs(optics({ ...c, sensor: "aps" }).crop - 1.53) < 0.01);
  assert.ok(optics({ ...c, lens: 200 }).fov < optics({ ...c, lens: 12 }).fov);
});
test("Light power scales with watts, dimmer and flash fractions", () => {
  const s = setup(),
    l = s.gear[0];
  const value = energy(l, s.camera);
  assert.equal(energy({ ...l, watts: 600 }, s.camera), value * 2);
  assert.equal(energy({ ...l, power: l.power / 2 }, s.camera), value / 2);
  l.mode = "flash";
  const power = energy(l, s.camera);
  assert.equal(energy({ ...l, stops: 6 }, s.camera), power / 2);
  assert.equal(energy(l, { ...s.camera, shutter: 15 }), power);
  l.enabled = false;
  s.gear[1].enabled = false;
  assert.equal(illuminate(s).sources.length, 0);
});
test("Reflector finish and orientation change the bounce samples", () => {
  const s = setup("clamshell");
  const measure = () => illuminate(s).bounces.reduce((a, b) => a + b.power.length(), 0);
  const original = measure();
  s.gear[1].finish = "black";
  assert.notEqual(original, measure());
  s.gear[1].finish = "silver";
  Object.assign(s.gear[1], { track: false, tilt: -80 });
  assert.notEqual(original, measure());
});
test("Resting geometry, including tilted and rolled fixtures, clears the floor", () => {
  const s = setup(),
    studio = new Studio();
  for (const type of ["flat", "bounce", "flag"]) add(s, type);
  const failures = new Set();
  for (const mod of Object.keys(mods))
    for (const tilt of [-90, -45, 0, 45, 85])
      for (const roll of [0, 37, 90]) {
        s.gear[0].mod = mod;
        s.gear[0].size = 180;
        s.camera.landscape = tilt > 0;
        for (const o of [...s.gear, s.camera]) {
          Object.assign(o, { y: -1, tilt, roll, track: false });
        }
        constrain(s);
        studio.set(s);
        for (const o of [...s.gear, s.camera]) {
          assert.ok(o.y >= clearance(o) - 1e-5);
          const v = V();
          studio.parts.get(o.id).traverse((m) => {
            if (!m.isMesh) return;
            const pts = m.geometry.attributes.position;
            for (let i = 0; i < pts.count; i++) {
              v.fromBufferAttribute(pts, i).applyMatrix4(m.matrixWorld);
              if (v.y < -0.002)
                failures.add(o.type + " " + (o.mod || "") + " " + tilt + " " + roll + " " + v.y.toFixed(3));
            }
          });
        }
      }
  assert.equal(failures.size, 0, [...failures].slice(0, 12).join(", "));
});
test("History groups gestures, supports cancellation and branches after undo", () => {
  const h = new History(setup());
  h.begin();
  h.state.camera.lens = 29;
  h.begin();
  h.state.camera.lens = 200;
  h.end();
  assert.equal(h.past.length, 1);
  h.undo();
  assert.equal(h.state.camera.lens, 85);
  h.redo();
  assert.equal(h.state.camera.lens, 200);
  h.begin();
  h.state.camera.lens = 55;
  h.cancel();
  assert.equal(h.state.camera.lens, 200);
  h.undo();
  h.begin();
  add(h.state, "flat");
  h.end();
  assert.equal(h.future.length, 0);
});
test("Invalid imports leave no partially valid setup", () => {
  for (const mutate of [
    (s) => (s.camera.lens = 0),
    (s) => s.gear.push(s.gear[0]),
    (s) => (s.model.pose = "__proto__"),
    (s) => (s.paper.color = "red"),
    (s) => (s.gear[0].type = "camera"),
    (s) => (s.gear[1].power = 999),
    (s) => (s.next = -2),
  ]) {
    const s = setup();
    mutate(s);
    assert.throws(() => loadSetup(JSON.stringify(s)));
  }
});
