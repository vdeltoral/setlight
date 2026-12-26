import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import {
  setup,
  focusDistance,
  toggleFocus,
  manual,
  aimPoint,
  aimAt,
  presets,
  at,
  axes,
  rotate,
  modelScale,
  frame,
  sensors,
  poses,
  optics,
  pose,
  mods,
  constrain,
  V,
  add,
  History,
  energy,
  emission,
  exposure,
  metre,
  temperature,
  passive,
  clearance,
  face,
  mirror,
  isolate,
  cameraFocus,
  paperGap,
  depthOfField,
} from "../src/setup.js";
import { POSES, loadFigure, patches } from "../src/figure.js";
import { Studio } from "../src/studio.js";
import { loadSetup, encodeSetup, decodeSetup } from "../src/files.js";
import { illuminate, meteredEV } from "../src/light.js";
import {
  fullReading,
  setFullReading,
  source,
  sampleSource,
  directSignal,
  SKIN_LIFT,
  PASSES,
} from "../src/emitters.js";

function camera(c) {
  const { aspect, fov } = optics(c);
  const cam = new PerspectiveCamera(fov, aspect, 0.075, 450);
  cam.position.copy(at(c));
  cam.up.copy(axes(c).up);
  cam.lookAt(at(c).add(axes(c).forward));
  cam.updateMatrixWorld();
  return cam;
}
await loadFigure();
const near = (a, b, within = 1e-9) => assert.ok(Math.abs(a - b) < within, a + " is not near " + b);
test("Every stock setup round trips and points the camera at the model", () => {
  for (const key of Object.keys(presets)) {
    const s = setup(key);
    assert.deepEqual(loadSetup(JSON.stringify(s)), s);
    assert.ok(Math.abs(face(s).project(camera(s.camera)).x) < 0.01);
  }
});
test("Lights float, even in old setups with a stand offset. Camera and paper keep their supports", () => {
  const old = setup();
  old.gear[0].boom = 3;
  const s = loadSetup(JSON.stringify(old));
  assert.deepEqual(s, setup());
  const studio = new Studio();
  studio.set(s);
  for (const light of s.gear) {
    const group = studio.parts.get(light.id);
    assert.deepEqual(group.children, [group.userData.head]);
    assert.equal(group.userData.panel.parent, group.userData.head);
  }
  assert.equal(studio.parts.get("camera").userData.stand.userData.struts.length, 4);
  assert.equal(studio.parts.get("paper").children.filter((g) => g.userData.struts).length, 2);
});
test("Full length fits every pose on every sensor, including the nearest foot", () => {
  const s = setup(),
    studio = new Studio(),
    c = s.camera;
  for (const p of Object.keys(poses)) {
    pose(s, p);
    studio.set(s);
    const world = studio.parts.get("model").matrixWorld;
    for (const sensor of Object.keys(sensors))
      for (const lens of [12, 200])
        for (const landscape of [true, false]) {
          Object.assign(c, { sensor, lens, landscape });
          frame(s, "full");
          const cam = camera(c),
            v = V();
          const points = POSES[p].whole.attributes.position;
          let extent = 0;
          for (let i = 0; i < points.count; i++) {
            v.fromBufferAttribute(points, i).applyMatrix4(world).project(cam);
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
test("Standing height, face tracking and framing use the same model scale", () => {
  const s = setup(),
    studio = new Studio();
  assert.equal(s.model.height, 70 / 12);
  for (const height of [s.model.height, 4.5, 7]) {
    for (const key of Object.keys(poses)) {
      pose(s, key, height);
      studio.set(s);
      const mesh = POSES[key],
        world = studio.parts.get("model").matrixWorld;
      assert.ok(face(s).distanceTo(mesh.face.clone().applyMatrix4(world)) < 1e-6);
      if (key === "stand") assert.ok(Math.abs(mesh.bounds.max.clone().applyMatrix4(world).y - height) < 1e-6);
      assert.ok(Math.abs(mesh.bounds.min.clone().applyMatrix4(world).y) < 0.001);
      assert.ok(Math.abs(face(s).project(camera(s.camera)).x) < 1e-6);
      assert.equal(loadSetup(JSON.stringify(s)).model.height, height);
    }
  }
});
test("Camera and light targets stay fixed when the source moves and release on manual rotation", () => {
  const s = setup();
  for (const o of [s.camera, s.gear[0]]) {
    const start = at(o),
      end = V(-1.1, 3.2, 5.3);
    aimAt(o, end);
    constrain(s);
    assert.deepEqual(at(o), start);
    assert.equal(o.track, false);
    assert.deepEqual(aimPoint(s, o), end);
    assert.ok(axes(o).forward.dot(end.clone().sub(start).normalize()) > 0.999999);
    o.x += 2;
    constrain(s);
    assert.ok(axes(o).forward.dot(end.clone().sub(at(o)).normalize()) > 0.999999);
    assert.deepEqual(loadSetup(JSON.stringify(s)), s);
    aimAt(o, V(0, -1, 5));
    assert.equal(aimPoint(s, o).y, 0);
    manual(o, "yaw");
    assert.equal(o.aim, null);
  }
  frame(s, "bust");
  assert.ok(Math.abs(aimPoint(s, s.camera).project(camera(s.camera)).y) < 1e-6);
});
test("A moved light keeps its direction unless it is set to stay on its target", () => {
  const s = setup(),
    lamp = s.gear[0],
    { yaw, tilt } = lamp;
  assert.equal(lamp.follow, false);
  // The lights still go along when the model changes height or pose.
  pose(s, "floor");
  assert.ok(aimPoint(s, lamp).distanceTo(face(s)) < 1e-6);
  pose(s, "stand");
  const move = () => {
    manual(lamp, "x");
    lamp.x += 1.5;
    constrain(s);
  };
  const before = [lamp.yaw, lamp.tilt];
  move();
  assert.deepEqual([lamp.yaw, lamp.tilt, lamp.track], [...before, false]);
  near(lamp.yaw, yaw, 0.01);
  near(lamp.tilt, tilt, 0.01);
  lamp.follow = true;
  constrain(s);
  const target = aimPoint(s, lamp);
  move();
  assert.ok(aimPoint(s, lamp).distanceTo(target) < 1e-6);
  assert.notEqual(lamp.yaw, before[0]);
  assert.deepEqual(loadSetup(JSON.stringify(s)), s);
});
test("Older setups retain manual edits and get the new default height", () => {
  const s = setup("split");
  delete s.model.height;
  delete s.camera.aim;
  delete s.gear[0].aim;
  delete s.gear[0].beam;
  delete s.gear[0].focus;
  delete s.gear[0].output;
  Object.assign(s.camera, { frame: "", track: false, tilt: 15 });
  const restored = loadSetup(JSON.stringify(s));
  assert.equal(restored.model.height, 70 / 12);
  assert.equal(restored.camera.tilt, 15);
  assert.equal(restored.gear[0].aim, null);
  assert.equal(restored.gear[0].focus, 0);
  assert.equal(restored.gear[0].output, 0);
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
test("A flat meter at 1 m agrees with the entered lux and flash readings through a large modifier", async () => {
  const s = setup("single"),
    lamp = s.gear[0],
    f = face(s);
  Object.assign(lamp, { x: f.x, y: f.y, z: f.z + metre, power: 100, size: 150 });
  Object.assign(s.camera, { iso: 100, f: 8, shutter: 125 });
  constrain(s);
  const reading = () => illuminate(s).readings()[0];
  setFullReading(lamp, 20000);
  near(fullReading(lamp), 20000);
  near(reading().aperture, 8);
  near((reading().signal * exposure(s.camera)) / Math.PI, 1);
  s.camera.shutter = 250;
  near(reading().aperture, Math.sqrt(32));
  lamp.power = 50;
  near(reading().aperture, 4);
  near(fullReading(lamp), 20000);
  Object.assign(lamp, { mode: "flash", output: 0, stops: 0 });
  setFullReading(lamp, 8);
  near(reading().aperture, 8);
  s.camera.shutter = 15;
  lamp.stops = 2;
  near(reading().aperture, 4);
  s.camera.iso = 400;
  near(reading().aperture, 8);
  const restored = await decodeSetup(await encodeSetup(s));
  near(fullReading(restored.gear[0]), 8);
  assert.deepEqual(restored, s);
});
test("White balance has no effect on exposure, light ratios, or the incident meter", () => {
  const s = setup("warm"),
    base = illuminate(s),
    ev = meteredEV(s);
  for (const t of [2000, 3200, 5600, 6500, 10000]) {
    s.camera.wb = t;
    const lit = illuminate(s);
    assert.deepEqual(lit.readings(), base.readings());
    assert.equal(meteredEV(s), ev);
    const neutral = temperature(t).multiply(lit.balance);
    near(neutral.distanceTo(V(1, 1, 1)), 0);
    near(temperature(t).dot(V(0.2126, 0.7152, 0.0722)), 1, 0.001);
  }
});
test("Beam zoom redistributes a fixed amount of energy before the gobo", () => {
  const s = setup("single"),
    lamp = s.gear[0];
  for (const [mod, beam] of [
    ["hard", 10],
    ["hard", 100],
    ["dish", 0],
    ["softbox", 0],
    ["octa", 0],
  ]) {
    Object.assign(lamp, { mod, beam });
    const l = source(lamp, s);
    let power = 0;
    const N = 8192;
    // Solid angle is uniform in the cosine of the polar angle.
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const p = l.position
        .clone()
        .addScaledVector(l.forward, u)
        .addScaledVector(l.right, Math.sqrt(1 - u * u));
      power += l.flux(p).x;
    }
    near((2 * Math.PI * power) / N, emission(lamp, s.camera).x * mods[mod].eff, 0.001);
    near(l.glow.x * l.area, l.intensity.x);
  }
});
test("A close square diffuser follows its projected solid angle and approaches inverse square at distance", () => {
  const s = setup("single"),
    lamp = s.gear[0];
  lamp.mod = "square";
  // Compare a flat panel with the formula, without the hot centre.
  const { bright } = mods.square;
  mods.square.bright = [0, 0, 1, 0];
  const l = source(lamp, s);
  mods.square.bright = bright;
  const radiance = l.glow.dot(V(0.2126, 0.7152, 0.0722));
  // On axis a uniformly bright square subtends 4t atan(t) projected
  // steradians, with t the sine of the angle to the middle of a side.
  const half = 11 / 12;
  function measure(d) {
    const t = half / Math.hypot(d, half);
    const point = l.position.clone().addScaledVector(l.forward, d);
    const signal = directSignal(l, point);
    near(signal / (radiance * 4 * t * Math.atan(t)), 1, 0.02);
    return signal;
  }
  assert.ok(measure(1) / measure(2) < 3);
  near(measure(10) / measure(20), 4, 0.05);
});
test("A hot centre moves light across the diffuser without changing the total", () => {
  const s = setup("single"),
    lamp = s.gear[0];
  const ratio = (mod) => {
    lamp.mod = mod;
    const l = source(lamp, s);
    const sum = (list) => list.reduce((sum, p) => sum + p.weight, 0);
    const few = Array.from({ length: PASSES }, (_, i) => sampleSource(l, i));
    near(sum(few) / PASSES, 1);
    // Every pass carries nearly the same light, so a drag never flickers.
    assert.ok(few.every((p) => p.weight > 0.6 && p.weight < 1.5) || mod === "dish", mod);
    // Brightness is the light that leaves each part, over the size of that part.
    const points = Array.from({ length: 32 * PASSES }, (_, i) => sampleSource(l, i));
    const reach = Math.min(...l.extent),
      disc = (r) => Math.PI * (r * reach) ** 2;
    const from = (p) => p.position.distanceTo(l.position) / reach;
    return (
      sum(points.filter((p) => from(p) < 0.3)) /
      disc(0.3) /
      (sum(points.filter((p) => from(p) > 0.8)) / (l.area - disc(0.8)))
    );
  };
  // About a stop from centre to edge, and a dark plate in a beauty dish.
  for (const mod of ["octa", "softbox", "square", "strip"])
    assert.ok(ratio(mod) > 1.6 && ratio(mod) < 3, mod);
  assert.ok(ratio("hard") > 5);
  assert.ok(ratio("dish") < 0.3);
});
test("A grid passes half the light at its rated angle, keeps the axis bright and cuts the spill", async () => {
  const s = setup("single"),
    lamp = s.gear[0];
  lamp.mod = "strip";
  const at = (grid, angle, side = "right") => {
    lamp.grid = grid;
    const l = source(lamp, s),
      a = (angle * Math.PI) / 180;
    return l.flux(
      l.position
        .clone()
        .addScaledVector(l.forward, 5 * Math.cos(a))
        .addScaledVector(l[side], 5 * Math.sin(a)),
    ).x;
  };
  for (const grid of [20, 30, 40, 50]) {
    near(at(grid, 0) / at(0, 0), 0.9);
    for (const side of ["right", "up"]) near(at(grid, grid / 2, side) / at(0, grid / 2, side), 0.45);
    assert.equal(at(grid, 50), 0);
  }
  // The wall behind the model loses the light that the key spilled on it.
  const spill = (grid) => {
    lamp.grid = grid;
    return illuminate(s)
      .bounces.filter((b) => !b.body && !b.gate)
      .reduce((sum, b) => sum + b.power.y, 0);
  };
  assert.ok(spill(30) < spill(0) / 3);
  lamp.grid = 40;
  assert.deepEqual(await decodeSetup(await encodeSetup(s)), s);
  for (const change of [{ grid: 35 }, { grid: "40" }, { mod: "umbrella" }]) {
    const bad = structuredClone(s);
    Object.assign(bad.gear[0], change);
    assert.throws(() => loadSetup(JSON.stringify(bad)));
  }
  delete lamp.grid;
  assert.equal(loadSetup(JSON.stringify(s)).gear[0].grid, 0);
});
test("A flag or unlit softbox intercepts a key and a blocked beam cannot register at the face", () => {
  const s = setup("single"),
    l = s.gear[0];
  l.mod = "square";
  const p = at(l).lerp(face(s), 0.5);
  const flag = passive("flag", "flag", "Flag", p.x, p.y, p.z, "black");
  Object.assign(flag, { yaw: l.yaw, tilt: l.tilt });
  s.gear.push(flag);
  assert.equal(illuminate(s).readings()[0].signal, 0);
  s.gear[1] = { ...l, ...p, id: "off", enabled: false, mod: "softbox" };
  assert.equal(illuminate(s).readings()[0].signal, 0);
  s.gear[1].x += 4;
  assert.ok(illuminate(s).readings()[0].signal > 0);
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
test("Zooming a hard light or gobo changes its footprint, but leaves the aim intact", () => {
  const s = setup("single");
  const o = s.gear[0];
  for (const mod of ["hard", "spot"]) {
    o.mod = mod;
    const { right, forward } = axes(o);
    const center = at(o).addScaledVector(forward, 5);
    const edge = center.clone().addScaledVector(right, 0.85);
    o.beam = 90;
    const wide = illuminate(s).sources[0];
    o.beam = 16;
    const narrow = illuminate(s).sources[0];
    assert.deepEqual(narrow.forward, wide.forward);
    assert.ok(wide.flux(edge).length() > 0);
    assert.equal(narrow.flux(edge).length(), 0);
    assert.ok(narrow.flux(center).length() > wide.flux(center).length());
    assert.equal(loadSetup(JSON.stringify(s)).gear[0].beam, 16);
  }
});
test("Snoot autofocus follows the subject, and a locked distance survives repositioning and import", () => {
  const s = setup("window"),
    l = s.gear[0];
  const d = focusDistance(s, l);
  assert.ok(Math.abs(d - face(s).distanceTo(at(l))) < 1e-8);
  s.model.z += 2;
  constrain(s);
  assert.ok(Math.abs(focusDistance(s, l) - d) > 0.5);
  toggleFocus(s, l);
  const locked = l.focus;
  l.z += 2;
  constrain(s);
  assert.equal(focusDistance(s, l), locked);
  const imported = loadSetup(JSON.stringify(s));
  assert.equal(imported.gear[0].focus, locked);
  toggleFocus(s, l);
  assert.equal(l.focus, 0);
  assert.notEqual(focusDistance(s, l), locked);
});
test("Opposite edges of the aperture agree on the focused blinds but diverge away from the focus plane", () => {
  const s = setup("window"),
    l = s.gear[0];
  const edges = (distance, offset) => {
    const lamp = illuminate(s).sources[0];
    const point = at(l)
      .addScaledVector(lamp.forward, distance)
      .addScaledVector(lamp.up, offset * distance);
    return [-1, 1].map((sign) => lamp.flux(point, at(l).addScaledVector(lamp.up, sign / 12)).length());
  };
  const sample = (distance) => edges(distance, 0.012).map((v) => v > 0);
  const d = focusDistance(s, l);
  assert.deepEqual(sample(d), [false, false]);
  // The feathered edge must transmit a fraction of the open slat.
  const penumbra = edges(d, 0.014),
    clear = edges(d, 0.031);
  for (let i = 0; i < 2; i++) assert.ok(0 < penumbra[i] && penumbra[i] < clear[i]);
  l.focus = 3.5;
  assert.equal(sample(d).filter(Boolean).length, 1);
  assert.deepEqual(sample(3.5), [false, false]);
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
    (s) => (s.model.height = 50),
    (s) => (s.gear[0].beam = -6),
    (s) => (s.gear[0].focus = -5),
    (s) => (s.gear[0].output = -1),
    (s) => (s.gear[0].output = 1e20),
    (s) => (s.camera.aim = { x: 1, y: 1, z: 1 }),
    (s) => Object.assign(s.gear[0], { track: false, aim: { x: 0, y: -2, z: 1 } }),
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

test("Mirroring moves everything across the center line and twice is a no-op", () => {
  for (const key of Object.keys(presets)) {
    const s = setup(key);
    const before = structuredClone(s);
    mirror(s);
    for (const [i, g] of s.gear.entries()) near(g.x, -before.gear[i].x);
    mirror(s);
    for (const [i, g] of s.gear.entries())
      for (const k of ["x", "y", "z", "yaw", "tilt", "roll"]) near(g[k], before.gear[i][k]);
  }
});
test("Solo turns off the other lights in a copy", () => {
  const s = setup("soft"),
    [key, rim] = s.gear;
  const alone = isolate(s, key.id);
  const on = (o) => alone.gear.find((g) => g.id === o.id).enabled !== false;
  assert.ok(on(key) && !on(rim));
  assert.notEqual(rim.enabled, false);
  assert.equal(isolate(s, null).gear.length, 2);
});
test("Focus follows the nearer eye and depth of field narrows with a wider aperture", () => {
  const s = setup("soft"),
    c = s.camera;
  const eyes = cameraFocus(s);
  c.z += 1;
  assert.ok(cameraFocus(s) > eyes + 0.9);
  c.focus = 4;
  assert.equal(cameraFocus(s), 4);
  const range = (f) => {
    c.f = f;
    const [a, b] = depthOfField(s);
    assert.ok(a < 4 && b > 4);
    return b - a;
  };
  assert.ok(range(1.4) < range(4) && range(4) < range(16));
  // 85 mm at f/1.4 and 4 ft with 0.03 mm of blur is about 0.7 inches.
  near(range(1.4) * 12, 0.65, 0.1);
  c.lens = 12;
  c.f = 22;
  assert.equal(depthOfField(s)[1], Infinity);
});
test("Auto exposure offsets a change in output and gives up in the dark", () => {
  const s = setup("soft");
  near(meteredEV(s), 0, 0.11);
  for (const g of s.gear) g.power /= 4;
  near(meteredEV(s), 2, 0.11);
  for (const g of s.gear) g.enabled = false;
  assert.equal(meteredEV(s), null);
});
test("Links carry the whole setup and reject damaged or oversized ones", async () => {
  for (const key of Object.keys(presets)) {
    const s = setup(key);
    const code = await encodeSetup(s);
    assert.match(code, /^[\w-]+$/);
    assert.ok(code.length < 2000, key + " is " + code.length);
    assert.deepEqual(await decodeSetup(code), s);
  }
  const code = await encodeSetup(setup("soft"));
  for (const bad of ["", "AAAA", "%", code.slice(0, -20), "A".repeat(200000)])
    await assert.rejects(decodeSetup(bad));
  const bomb = await encodeSetup({ ...setup("soft"), title: "x".repeat(3e7) });
  await assert.rejects(decodeSetup(bomb));
});
test("Setups saved before focus and black and white still open", () => {
  const s = setup("window");
  delete s.camera.focus;
  delete s.camera.mono;
  const c = loadSetup(JSON.stringify(s)).camera;
  assert.ok(!c.focus && !c.mono);
});

import { firstLight, roomExample, modelExample } from "../src/examples.js";
import { walls, space, spaces, panes } from "../src/spaces.js";
import { weather, clock, parseClock } from "../src/weather.js";
test("Daylight and the visible window share the clear glass area, excluding frames, bars and doors", () => {
  const s = roomExample("home");
  s.gear = [];
  const wall = walls(s.room).find((w) => w.side === "left"),
    glass = panes(wall);
  assert.equal(glass.length, 2);
  const [l] = illuminate(s).sources;
  near(l.area, (4 - 0.1 - 0.055) * (4.2 - 0.1));
  for (let i = 0; i < PASSES; i++) {
    const p = sampleSource(l, i).position;
    assert.ok(
      glass.some(
        (g) => Math.abs(p.z - g.position.z) <= g.width / 2 && Math.abs(p.y - g.position.y) <= g.height / 2,
      ),
    );
  }
  s.camera.shutter *= 2;
  near(illuminate(s).sources[0].glow.x, l.glow.x / 2);
});

test("The landing portraits use black, white and black crew necks", () => {
  for (const [key, color] of [
    ["curls-black", "#18171d"],
    ["short-white", "#f6f4ef"],
    ["bob-black", "#18171d"],
  ]) {
    const { model } = modelExample(key);
    assert.equal(model.outfit, "crew");
    assert.equal(model.suit, color);
  }
});

test("Doubling the key-to-backdrop distance quarters direct light at the same angle", () => {
  const close = firstLight({ angle: 0, gap: 4 });
  const distance = close.gear[0].z - close.paper.z;
  const far = firstLight({ angle: 0, gap: 4 + distance });
  assert.deepEqual(far.gear, close.gear);
  assert.deepEqual(far.camera, close.camera);
  assert.deepEqual(far.model, close.model);
  near(paperGap(close), 4);
  near(paperGap(far), 4 + distance);
  // Sample along the same ray to hold the angle of incidence constant.
  const keyAtPaper = (s) => {
    const key = illuminate(s).sources[0];
    return key.flux(key.position.clone().setZ(s.paper.z)).length();
  };
  assert.ok(keyAtPaper(close) > 0);
  near(keyAtPaper(far), keyAtPaper(close) / 4);
});

test("The black V-flat cuts the camera-right rim and transfers with the setup", async () => {
  const original = firstLight(),
    flagged = firstLight({ flat: true });
  assert.ok(!original.gear.some((o) => o.type === "flat"));
  const panel = flagged.gear.find((o) => o.type === "flat");
  assert.ok(panel.x > flagged.model.x && axes(panel).forward.x < 0);
  assert.equal(panel.finish, "black");
  const before = illuminate(original).readings(),
    after = illuminate(flagged).readings();
  assert.ok(before[2].signal > 0);
  // Part of the stripbox extends above the top of the panel.
  assert.ok(after[2].signal < before[2].signal * 0.1);
  near(after[0].signal, before[0].signal);
  near(after[1].signal, before[1].signal);
  assert.deepEqual(await decodeSetup(await encodeSetup(flagged)), flagged);
});

test("Studio dimensions, window positions, backdrop transforms and models travel with setup links", async () => {
  const old = setup();
  delete old.room;
  for (const field of ["face", "build", "hairstyle", "outfit"]) delete old.model[field];
  for (const field of ["visible", "x", "y", "z", "yaw"]) delete old.paper[field];
  assert.deepEqual(loadSetup(JSON.stringify(old)), setup());
  for (const key of Object.keys(spaces)) {
    const s = modelExample("bob-white");
    s.room = space(key);
    Object.assign(s.paper, { x: 1, z: 2, y: 8, yaw: 23, visible: key === "white" });
    constrain(s);
    assert.deepEqual(await decodeSetup(await encodeSetup(s)), s);
  }
  const s = roomExample("loft");
  const w = s.room.walls.left;
  w.slots[1] = "small";
  w.levels[1] = "low";
  const y = walls(s.room)[1].holes[1].position.y;
  w.levels[1] = "high";
  assert.ok(walls(s.room)[1].holes[1].position.y > y);
  assert.deepEqual(loadSetup(JSON.stringify(s)), s);
});
test("Light builds up between walls as it does in an integrating sphere", () => {
  const indirect = (key) => {
    const s = setup("single");
    s.room = space(key);
    s.paper.visible = false;
    for (const wall of Object.values(s.room.walls)) wall.slots.fill("wall");
    constrain(s);
    const total = (list) => list.reduce((sum, b) => sum + b.power.y, 0);
    const paths = illuminate(s).bounces.filter((b) => !b.body);
    return total(paths.filter((b) => b.gate)) / total(paths.filter((b) => !b.gate));
  };
  // The area-weighted reflectance r of each room gives r / (1 - r) for the
  // later bounces if the walls are evenly lit. A softbox lights them unevenly.
  near(indirect("white") / 1.64, 1, 0.2);
  near(indirect("black") / 0.28, 1, 0.25);
});
test("A window sends more light down from the sky than up from the ground", () => {
  const s = roomExample("home");
  s.gear = [];
  const [l] = illuminate(s).sources;
  const toward = (rise) =>
    l.flux(l.position.clone().addScaledVector(l.forward, 3).addScaledVector(l.up, rise)).length();
  assert.ok(toward(-2) > 4 * toward(2));
});
test("Clothing colours the light that the body reflects", () => {
  const s = setup("single");
  const cast = () => {
    const sum = illuminate(s)
      .bounces.filter((b) => b.body)
      .reduce((v, b) => v.add(b.power), V());
    return sum.x / sum.z;
  };
  s.model.suit = "#c02020";
  const red = cast();
  s.model.suit = "#2020c0";
  assert.ok(red > 2 * cast());
});
test("Skin under the edge of the suit reflects no light", () => {
  const s = setup("single"),
    { points } = patches(s.model, 8, PASSES),
    under = points.filter((q) => q.hidden);
  assert.ok(under.length > 0 && under.length < points.length / 4);
  assert.ok(under.every((q) => q.part !== "suit"));
  const lit = illuminate(s).bounces.filter((b) => b.body && !b.gate),
    q = rotate(s.model),
    scale = modelScale(s.model);
  for (const { p } of under) {
    const world = p.clone().multiplyScalar(scale).applyQuaternion(q).add(at(s.model));
    assert.ok(!lit.some((b) => b.p.clone().addScaledVector(b.n, -SKIN_LIFT).distanceTo(world) < 1e-6));
  }
});
test("Light that has bounced once also reaches the model and takes its colour", () => {
  const s = roomExample("white");
  const cast = (suit) => {
    s.model.suit = suit;
    const sum = illuminate(s)
      .bounces.filter((b) => b.body && b.gate)
      .reduce((v, b) => v.add(b.power), V());
    return sum.x / sum.z;
  };
  assert.ok(cast("#c02020") > 1.5 * cast("#2020c0"));
});
test("A black V-flat still returns the few percent that its surface reflects", () => {
  const s = setup("single");
  s.paper.visible = false;
  s.gear.length = 1;
  add(s, "flat");
  const flat = s.gear.at(-1);
  Object.assign(flat, { x: 3.5, z: 6, open: 180 });
  aimAt(flat, at(s.gear[0]).setY(flat.y));
  const total = (finish) => {
    flat.finish = finish;
    return illuminate(s)
      .bounces.filter((b) => !b.body && !b.gate && Math.abs(b.normal.y) < 0.5)
      .reduce((sum, b) => sum + b.power.y, 0);
  };
  const share = total("black") / total("white");
  assert.ok(share > 0.02 && share < 0.12, "black returns " + share + " of white");
});
test("Daylight comes from windows, respects shutter time, and stops at closed doors", () => {
  const s = roomExample("loft");
  s.gear = [];
  const lit = illuminate(s);
  assert.deepEqual(
    lit.sources.map((l) => l.name),
    ["Back windows", "Left windows"],
  );
  assert.ok(lit.readings().every((v) => v.signal > 0));
  s.camera.shutter *= 2;
  near(illuminate(s).readings()[1].signal, lit.readings()[1].signal / 2);
  s.room.walls.back.slots.fill("door");
  s.room.walls.left.slots.fill("wall");
  assert.equal(illuminate(s).sources.length, 0);
});
const sunny = (time, key = "loft") => {
  const s = roomExample(key);
  s.gear = [];
  Object.assign(s.room, { time, clouds: 0 });
  return s;
};
test("The sun rises in the east, stands in the south at noon and sets in the west", () => {
  const { room } = sunny(720);
  // The back wall (-z) faces west, so the left wall (-x) faces south.
  const at = (time, facing = 270) => weather({ ...room, time, facing });
  near(at(720).altitude, 50, 1e-6);
  assert.ok(at(720).direction.x < -0.6 && Math.abs(at(720).direction.z) < 1e-9);
  near(at(360).direction.z, 1, 1e-9);
  near(at(1080).direction.z, -1, 1e-9);
  // Turned to face south, the back wall gets the noon sun.
  assert.ok(at(720, 180).direction.z < -0.6);
  assert.ok(at(1065).kelvin < 3000 && at(720).kelvin > 5200);
});
test("Clouds move light from the sun to the sky, and night is dark", () => {
  const at = (clouds, time = 720) => weather({ ...sunny(time).room, clouds });
  assert.ok(at(0).beam > at(50).beam && at(50).beam > at(90).beam);
  assert.equal(at(100).beam, 0);
  near(at(100).sky, 20000, 300);
  assert.ok(at(0).tint.z > at(100).tint.z);
  assert.ok(at(0, 1080).sky < 500 && at(0, 1080).sky > 100);
  assert.equal(illuminate(sunny(60)).sources.length, 0);
});
test("Rooms saved before the weather could change open under an overcast noon sky", () => {
  const s = roomExample("loft"),
    old = structuredClone(s);
  for (const key of ["time", "clouds", "facing"]) delete old.room[key];
  assert.deepEqual(loadSetup(JSON.stringify(old)), s);
});
test("Sunlight enters only through glass that faces the sun, at full strength anywhere in the beam", () => {
  const s = sunny(1020),
    sun = () => illuminate(s).sources.find((l) => l.name === "Sun"),
    l = sun(),
    { direction } = weather(s.room),
    [back] = walls(s.room);
  const pane = panes(back)[4].position;
  const lit = (from, reach) => l.flux(from.clone().addScaledVector(direction, -reach)).length();
  assert.ok(lit(pane, 2) > 0);
  near(lit(pane, 2), lit(pane, 12));
  // Behind the frame between two windows.
  const { x, width } = back.holes[0];
  assert.equal(lit(back.center.clone().setX(x + width / 2 + 0.05), 6), 0);
  s.room.walls.back.slots.fill("door");
  s.room.walls.left.slots.fill("wall");
  assert.equal(sun(), undefined);
  assert.ok(!illuminate(sunny(600, "home")).sources.some((l) => l.name === "Sun" && !l.beam));
});
test("Walls and floors return the whole sunbeam that lands on them", () => {
  const s = sunny(780, "home");
  s.model.x = 5;
  s.model.z = 14;
  constrain(s);
  const { sources, bounces } = illuminate(s),
    index = sources.findIndex((l) => l.name === "Sun"),
    sun = sources[index],
    first = bounces.filter((b) => b.index === index && !b.gate && !b.body);
  const floor = V(0, 0, 0)
    .setScalar(1)
    .multiply(sun.intensity)
    .multiplyScalar(sun.beam / Math.PI);
  const albedo = first.reduce((sum, b) => sum + b.power.y, 0) / floor.y;
  // The beam reaches the grey floor, which reflects about 16%.
  assert.ok(first.every((b) => b.normal.y === 1));
  near(albedo, 0.16, 0.03);
});
test("Times can be typed in the usual ways", () => {
  for (const [text, minutes] of [
    ["2:30 PM", 870],
    ["2pm", 840],
    ["14:30", 870],
    ["7", 420],
    ["12 am", 0],
    ["12:05 p.m.", 725],
  ])
    assert.equal(parseClock(text), minutes, text);
  for (const text of ["", "25:00", "13 pm", "9:75", "noon"]) assert.ok(Number.isNaN(parseClock(text)), text);
  for (const m of [0, 725, 1439]) assert.equal(parseClock(clock(m)), m);
});
test("Wall paint and clothing change the reflected light", () => {
  const s = roomExample("white");
  const bounce = () => illuminate(s).bounces.reduce((v, b) => v.add(b.power), V());
  const white = bounce();
  for (const w of Object.values(s.room.walls)) w.paint = "beige";
  const beige = bounce();
  assert.ok(white.z > beige.z && beige.x / beige.z > white.x / white.z);
  s.model.suit = "#000000";
  const dark = bounce();
  s.model.suit = "#ffffff";
  assert.ok(bounce().length() > dark.length());
});
test("Malformed rooms and appearance values are rejected", () => {
  for (const mut of [
    (s) => (s.room.width = Infinity),
    (s) => (s.room.height = -1),
    (s) => (s.room.daylight = 101),
    (s) => (s.room.time = 1440),
    (s) => (s.room.clouds = "50"),
    (s) => (s.room.facing = 10),
    (s) => (s.room.facing = "toString"),
    (s) => (s.room.walls.right.slots.length = 23),
    (s) => (s.room.walls.left.paint = "toString"),
    (s) => (s.room.walls.right.slots[0] = "open"),
    (s) => s.room.walls.left.levels.pop(),
    (s) => (s.model.outfit = "no"),
    (s) => (s.model.hairstyle = "__proto__"),
    (s) => (s.model.build = 4),
    (s) => (s.model.face = "other"),
    (s) => (s.paper.visible = "yes"),
  ]) {
    const s = roomExample("home");
    mut(s);
    assert.throws(() => loadSetup(JSON.stringify(s)));
  }
});
test("Custom figures deform the mesh without mutating other poses, setups or eye placement", () => {
  const studio = new Studio();
  for (const pose of Object.keys(poses)) {
    const subject = modelExample("bob-white");
    subject.model.pose = pose;
    const original = POSES[pose].whole.attributes.position;
    const before = original.array.slice();
    studio.set(subject);
    const g = studio.parts.get("model");
    assert.notDeepEqual(g.children[0].geometry.attributes.position.array, before);
    assert.deepEqual(original.array, before);
    assert.ok(g.children.every((mesh) => !mesh.isMesh || mesh.geometry.index.count % 3 === 0));
    assert.deepEqual(studio.eyes[0], POSES[pose].eyes[0].clone().applyMatrix4(g.matrixWorld));
  }
});
