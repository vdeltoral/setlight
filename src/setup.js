import { Vector3, Quaternion, Euler, Color, MathUtils } from "three";
import { POSES } from "./figure.js";
import { back } from "./spaces.js";
export const { clamp, degToRad: rad, radToDeg: deg } = MathUtils;
export const V = (...args) => new Vector3(...args);
export const at = (o) => V(o.x, o.y, o.z);
export const Y = V(0, 1, 0);
export const sensors = {
  full: ["Full frame", 36, 24],
  aps: ["APS-C", 23.6, 15.7],
  canon: ["Canon APS-C", 22.3, 14.9],
  mft: ["Micro Four Thirds", 17.3, 13],
  inch: ["1-inch", 13.2, 8.8],
  medium: ["Medium format 44×33", 43.8, 32.9],
};
export function optics(c) {
  const [name, long, short] = sensors[c.sensor];
  const [w, h] = c.landscape ? [long, short] : [short, long];
  return {
    name,
    w,
    h,
    aspect: w / h,
    crop: Math.hypot(36, 24) / Math.hypot(w, h),
    fov: deg(2 * Math.atan(h / (2 * c.lens))),
  };
}
export const faces = { oval: "Oval", round: "Round", square: "Square", heart: "Heart" };
export const builds = { regular: "Regular", lean: "Lean", athletic: "Athletic", full: "Full" };
export const styles = { bun: "Bun", crop: "Short crop", bob: "Bob", curly: "Curls" };
export const outfits = { sleeveless: "Sleeveless", crew: "Crew neck", roll: "Turtleneck" };
export const poses = { stand: "Standing", chin: "Chin up", stool: "On a stool", floor: "On the floor" };
export const frames = { bust: "Bust", three: "¾ length", full: "Full body" };
export const finishes = { white: "White", silver: "Silver", gold: "Gold", black: "Black" };
// "bright" shapes the front of the modifier: the falloff from centre to rim,
// the extra output and radius of a hot centre, and the radius of a deflector.
export const mods = {
  octa: {
    label: "Octabox",
    w: 47,
    h: 47,
    depth: 1.5,
    sides: 8,
    eff: 0.45,
    bright: [0.55, 0.3, 0.35, 0],
    fabric: true,
  },
  softbox: {
    label: "Softbox",
    w: 24,
    h: 36,
    depth: 1.08,
    sides: 4,
    eff: 0.45,
    bright: [0.55, 0.3, 0.35, 0],
    fabric: true,
  },
  square: {
    label: "Square softbox",
    fabric: true,
    w: 22,
    h: 22,
    depth: 0.86,
    sides: 4,
    eff: 0.45,
    bright: [0.5, 0.3, 0.35, 0],
  },
  strip: {
    label: "Stripbox",
    w: 12,
    h: 48,
    depth: 0.8,
    sides: 4,
    eff: 0.41,
    bright: [0.6, 0.3, 0.35, 0],
    fabric: true,
  },
  umbrella: { label: "Umbrella", w: 60, h: 60, depth: 1.1, sides: 16, eff: 0.6, bright: [0.7, 0.6, 0.35, 0] },
  dish: {
    label: "Beauty dish",
    w: 22,
    h: 22,
    depth: 0.48,
    sides: 48,
    eff: 0.56,
    cone: [57, 32],
    bright: [0.45, 0, 1, 0.34],
  },
  hard: {
    label: "Standard reflector",
    w: 7,
    h: 7,
    depth: 0.42,
    sides: 32,
    eff: 0.8,
    cone: [36, 24],
    bright: [0.5, 5, 0.3, 0],
  },
  slit: { label: "Gobo · Slit", w: 2, h: 2, depth: 1, sides: 32, eff: 0.12, cone: [21, 19], gobo: 1 },
  blinds: { label: "Gobo · Blinds", w: 2, h: 2, depth: 1, sides: 32, eff: 0.12, cone: [25, 21], gobo: 2 },
  spot: { label: "Gobo · Circle", w: 2, h: 2, depth: 1, sides: 32, eff: 0.12, cone: [21, 19], gobo: 3 },
};
export const beamAngle = (l) => {
  const m = mods[l.mod];
  return l.mod === "hard" || m.gobo ? l.beam || 2 * m.cone[0] : 0;
};
export const grids = { 0: "None", 20: "20°", 30: "30°", 40: "40°", 50: "50°" };
export const takesGrid = (l) => !!mods[l.mod].fabric;
export const isSnoot = (o) => o?.type === "light" && !!mods[o.mod].gobo;
export const minFocus = 0.5,
  maxFocus = 320;
export function focusDistance(s, light) {
  if (light.focus) return light.focus;
  const subject = face(s).sub(at(light));
  const axial = subject.dot(axes(light).forward);
  return clamp(axial > 0 ? axial : subject.length(), minFocus, maxFocus);
}
export function toggleFocus(s, light) {
  light.focus = light.focus ? 0 : focusDistance(s, light);
}
export const dimensions = (l) => {
  const m = mods[l.mod],
    k = l.size / 1200;
  const shape = { ...m, width: m.w * k, height: m.h * k, depth: m.depth * (0.4 + (0.6 * l.size) / 100) };
  if (l.beam && beamAngle(l)) {
    const half = l.beam / 2;
    shape.cone = [half, (half * m.cone[1]) / m.cone[0]];
    shape.goboScale = Math.tan(rad(m.cone[0])) / Math.tan(rad(half));
  }
  return shape;
};
export const presets = {
  soft: "Soft portrait",
  rembrandt: "Rembrandt",
  clamshell: "Clamshell",
  split: "Split light",
  cross: "Two rims",
  warm: "Warm & cool",
  white: "High key",
  floor: "Floor portrait",
  window: "Window blinds",
  loop: "Loop",
  butterfly: "Butterfly",
  short: "Short light",
  silhouette: "Silhouette",
  single: "One light",
};
export const apertures = [1, 1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22];
export const shutters = [15, 30, 50, 60, 80, 100, 125, 160, 200, 250, 500, 1000, 2000, 4000, 8000];
export const isos = [50, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1250, 1600, 3200, 6400];
export const roleNames = {
  camera: "Camera",
  model: "Model",
  paper: "Backdrop",
  light: "Light",
  flat: "V-flat",
  bounce: "Reflector",
  flag: "Flag",
};
export const objects = (s) => [...s.gear, s.camera, s.model, s.paper];
export const find = (s, id) => objects(s).find((o) => o.id === id);
export const modelScale = (m) => m.height / POSES.stand.bounds.max.y;
export const face = (s) =>
  POSES[s.model.pose].face
    .clone()
    .multiplyScalar(modelScale(s.model))
    .applyAxisAngle(Y, rad(s.model.yaw))
    .add(at(s.model));
export const rotate = (o) =>
  new Quaternion().setFromEuler(new Euler(-rad(o.tilt || 0), rad(o.yaw || 0), rad(o.roll || 0), "YXZ"));
export const axes = (o) => {
  const q = rotate(o);
  return {
    forward: V(0, 0, 1).applyQuaternion(q),
    right: V(1, 0, 0).applyQuaternion(q),
    up: V(0, 1, 0).applyQuaternion(q),
  };
};
// The camera focuses on the nearer eye unless a distance is set. Both are
// measured along the lens axis, like the marks on a focus ring.
export const minCameraFocus = 0.8;
export function cameraFocus(s) {
  const c = s.camera;
  if (c.focus) return c.focus;
  const { forward } = axes(c),
    scale = modelScale(s.model),
    q = rotate(s.model);
  const depth = POSES[s.model.pose].eyes.map((eye) =>
    eye.clone().multiplyScalar(scale).applyQuaternion(q).add(at(s.model)).sub(at(c)).dot(forward),
  );
  const near = Math.min(...depth);
  return near > 0 ? clamp(near, minCameraFocus, maxFocus) : maxFocus;
}
const MM = 304.8;
export const apertureRadius = (c) => c.lens / c.f / 2 / MM;
export function depthOfField(s) {
  const c = s.camera,
    f = c.lens,
    d = cameraFocus(s) * MM,
    blur = 0.03 / optics(c).crop,
    hyperfocal = (f * f) / (c.f * blur) + f;
  return [
    (d * (hyperfocal - f)) / (hyperfocal + d - 2 * f) / MM,
    d < hyperfocal ? (d * (hyperfocal - f)) / (hyperfocal - d) / MM : Infinity,
  ];
}
export function mirror(s) {
  for (const o of [s.camera, s.model, s.paper, ...s.gear]) {
    o.x = -o.x || 0;
    o.yaw = -o.yaw || 0;
    if (o.type !== "paper") o.roll = -o.roll || 0;
    if (o.boom) o.boom = -o.boom;
    if (o.aim) o.aim.x = -o.aim.x || 0;
  }
  return constrain(s);
}
export const isolate = (s, id) =>
  id
    ? {
        ...s,
        room: s.room && { ...s.room, daylight: 0 },
        gear: s.gear.map((o) => (o.type === "light" && o.id !== id ? { ...o, enabled: false } : o)),
      }
    : s;
export function point(o, direction) {
  if (direction.length() < 1e-6) return;
  const horizontal = Math.hypot(direction.x, direction.z);
  if (horizontal > 1e-8) o.yaw = deg(Math.atan2(direction.x, direction.z));
  o.tilt = deg(Math.atan2(direction.y, horizontal));
}
export const aimable = (o) => o?.type === "camera" || o?.type === "light";
export function aimPoint(s, o) {
  const target = face(s);
  if (o.track) return target.setY(target.y + (o.offset || 0));
  if (o.aim) return at(o.aim);
  const origin = at(o),
    n = axes(o).forward;
  const distance = Math.max(0.1, target.distanceTo(origin));
  return origin.addScaledVector(n, n.y < 0 ? Math.min(distance, -o.y / n.y) : distance);
}
export function aimAt(o, target) {
  const x = clamp(target.x, -140, 140),
    y = clamp(target.y, 0, 30),
    z = clamp(target.z, -140, 160);
  if (at(o).distanceTo(V(x, y, z)) < 0.05) return;
  o.track = false;
  o.aim = { x, y, z };
  if (o.type === "camera") o.frame = "";
  point(o, at(o.aim).sub(at(o)));
}
export function manual(o, key) {
  if (o.type === "camera") o.frame = "";
  // A moved light keeps its direction, unless it is set to stay on its target.
  const turns =
    ["tilt", "yaw"].includes(key) || (o.type === "light" && !o.follow && ["x", "y", "z"].includes(key));
  if (turns && "track" in o) {
    o.track = false;
    if (aimable(o)) o.aim = null;
  }
  if (key === "y" && "grounded" in o) o.grounded = false;
}
export function track(s, o) {
  const d = face(s).sub(at(o));
  if (o.type === "bounce") {
    const key = s.gear.find((l) => l.type === "light" && l.enabled);
    if (key) d.normalize().add(at(key).sub(at(o)).normalize());
  }
  if (o.type === "camera") d.y += o.offset;
  point(o, d);
}
export const clampYaw = (v) => ((((v + 180) % 360) + 360) % 360) - 180;
// Minimum pivot height depends on the actual tilt and roll of each part.
export function clearance(o) {
  const { up: u, right: r, forward: f } = axes(o);
  const x = Math.abs(r.y),
    y = Math.abs(u.y),
    z = Math.abs(f.y);
  switch (o.type) {
    case "camera":
      return Math.max(0.28 * x + 0.28 * y + 0.18 * z, 0.16 * Math.hypot(x, y) - 0.6 * f.y) + 0.015;
    case "flat": {
      const a = rad((180 - o.open) / 2);
      const tips = [-1, 1].map((k) => 3 * k * r.y * Math.cos(a) + 3 * f.y * Math.sin(a));
      return 3.4 * y + Math.max(0, ...tips.map((v) => -v)) + 0.055 * (z + x);
    }
    case "bounce":
      return (o.size / 24) * Math.hypot(x, y) + 0.035;
    case "flag":
      return 1.5 * x + 2 * y + 0.035 * z;
    case "light": {
      const m = dimensions(o),
        rect = m.sides === 4;
      const faceEdge = rect ? (x * m.width + y * m.height) / 2 : (Math.hypot(x, y) * m.width) / 2;
      return 0.04 + Math.max(faceEdge, 0.25 + (m.depth + 0.84) * Math.max(0, f.y), 0.4 + m.depth * f.y);
    }
    default:
      return 0;
  }
}
export function paperGap(s) {
  return at(s.model).sub(at(s.paper)).dot(axes(s.paper).forward);
}
export function constrain(s) {
  const m = s.model,
    b = POSES[m.pose].bounds;
  const room = s.room,
    p = s.paper;
  const half = room ? room.width / 2 - 0.15 : 140,
    near = room ? back + 0.15 : -140,
    far = room ? back + room.length - 0.15 : 160,
    top = room ? room.height - 0.18 : 30;
  m.x = clamp(m.x, -half, half);
  m.z = clamp(m.z, near, far);
  m.y = clamp(m.y, 0, Math.max(0, top - b.max.y * modelScale(m)));
  p.x = clamp(p.x, -half, half);
  p.z = clamp(p.z, near, far);
  p.y = clamp(p.y, 2, top);
  for (const o of [s.camera, ...s.gear]) {
    o.x = clamp(o.x, -half, half);
    o.z = clamp(o.z, near, far);
    o.y = clamp(o.y, 0, top);
    if (o.follow && !o.track && !o.aim) {
      const p = aimPoint(s, o);
      if (p.y <= 30 && Math.abs(p.x) <= 140 && Math.abs(p.z) <= 140) aimAt(o, p);
    }
    for (let i = 0; i < 12; i++) {
      if (o.track) track(s, o);
      else if (o.aim) point(o, at(o.aim).sub(at(o)));
      const min = clearance(o);
      if (o.grounded) o.y = min;
      if (o.y >= min - 1e-6) break;
      o.y = min;
    }
  }
  return s;
}
export function frame(s, how) {
  const c = s.camera,
    p = POSES[s.model.pose],
    f = face(s),
    { w, h } = optics(c);
  const scale = modelScale(s.model);
  const top = p.bounds.max.y * scale;
  const low = how === "full" ? 0 : Math.max(0.1, top - (how === "three" ? top * 0.75 : 1.86));
  const center = (low + top) * 0.5 + s.model.y;
  // Project the actual silhouette. The near knee in a seated pose can set
  // the limiting camera distance at short focal lengths.
  const back = at(c).sub(at(s.model));
  back.y = 0;
  if (back.length() < 0.01) back.set(0, 0, 1);
  back.normalize();
  const right = Y.clone().cross(back);
  const origin = V(f.x, center, f.z),
    ground = at(s.model);
  const q = rotate(s.model),
    v = V(),
    pos = p.whole.attributes.position;
  let d = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).multiplyScalar(scale);
    if (v.y < low) continue;
    v.applyQuaternion(q).add(ground).sub(origin);
    const reach = Math.max((2 * Math.abs(v.y)) / h, how === "bust" ? 0 : (2 * Math.abs(v.dot(right))) / w);
    d = Math.max(d, v.dot(back) + (reach * c.lens) / 0.89);
  }
  const place = origin.clone().addScaledVector(back, Math.max(0.8, d));
  Object.assign(c, {
    x: place.x,
    y: place.y,
    z: place.z,
    offset: center - f.y,
    track: true,
    aim: null,
    frame: how,
    roll: 0,
  });
  return constrain(s);
}
export function pose(s, key, height = s.model.height) {
  const before = face(s);
  s.model.pose = key;
  s.model.height = height;
  constrain(s);
  const delta = face(s).sub(before);
  for (const l of s.gear) if (l.track && !l.grounded) l.y += delta.y;
  if (s.camera.frame) frame(s, s.camera.frame);
  else if (s.camera.track) s.camera.y += delta.y;
  constrain(s);
}
const base = (type, id, x, y, z) => ({ type, id, x, y, z, yaw: 0, tilt: 0, roll: 0 });
export function light(id, name, mod, x, y, z, power, kelvin = 5600) {
  return {
    ...base("light", id, x, y, z),
    name,
    mod,
    power,
    kelvin,
    boom: 0,
    beam: 0,
    grid: 0,
    focus: 0,
    size: 100,
    watts: 300,
    ws: 400,
    output: 0,
    stops: 5,
    mode: "led",
    track: true,
    aim: null,
    follow: false,
    enabled: true,
    gel: "#ffffff",
  };
}
export function passive(type, id, name, x, y, z, finish = "white") {
  return {
    ...base(type, id, x, y, z),
    name,
    finish,
    open: 135,
    size: 42,
    enabled: true,
    grounded: type === "flat",
    track: type === "bounce",
    yaw: x > 0 ? -110 : 110,
  };
}
export function add(s, type, mod = "octa", source) {
  const n = s.gear.filter((o) => o.type === type).length + 1;
  const id = "g" + s.next++,
    name = (type === "light" && mods[mod]?.gobo ? "Optical snoot" : roleNames[type]) + " " + n,
    sign = n % 2 ? -1 : 1,
    m = s.model,
    f = face(s);
  let o;
  if (source)
    o = { ...source, id, x: source.x + 1, z: source.z + 1, name: source.name.slice(0, 29) + " copy" };
  else if (type === "light")
    o = light(
      id,
      name,
      mod,
      m.x + sign * (3.6 + (n % 3) * 0.5),
      f.y + 1,
      m.z + (n % 4 === 3 ? -2 : 2 + (n % 3)),
      mods[mod].cone ? 6 : 40,
    );
  else
    o = passive(
      type,
      id,
      name,
      m.x - sign * (type === "flat" ? 4 : 2.8),
      f.y - 0.55,
      m.z + 1.35,
      type === "bounce" ? "silver" : type === "flag" ? "black" : "white",
    );
  if (type === "light" && !source && Math.abs(o.x - m.x) < 1) o.boom = 3;
  s.gear.push(o);
  constrain(s);
  return id;
}
export function setup(key = "soft") {
  const model = {
    ...base("model", "model", 0, 0, 5),
    pose: "stand",
    face: "oval",
    build: "regular",
    hairstyle: "bun",
    outfit: "sleeveless",
    height: 70 / 12,
    yaw: -12,
    skin: "#d69b7e",
    suit: "#425565",
    hair: "#38211b",
  };
  const camera = {
    ...base("camera", "camera", 0, 4.9, 11),
    track: true,
    aim: null,
    frame: "bust",
    offset: 0,
    lens: 85,
    sensor: "full",
    landscape: false,
    ev: 0,
    iso: 200,
    f: 4,
    shutter: 125,
    wb: 5600,
    focus: 0,
    mono: false,
  };
  const paper = {
    type: "paper",
    id: "paper",
    x: 0,
    y: 9.3,
    z: 0,
    yaw: 0,
    visible: true,
    color: "#949494",
    width: 11,
    length: 11,
  };
  const k = light("key", "Key light", "octa", -3.5, 6.85, 8.55, 85, 5200);
  const r = light("rim", "Rim light", "strip", 3.45, 5.9, 3.45, 40, 6500);
  const fill = light("fill", "Fill light", "softbox", 4, 5.4, 9, 38);
  const flat = passive("flat", "flat", "V-flat", 3.45, 3.4, 6.6);
  const b = passive("bounce", "disc", "Reflector", 0, 3.32, 6.86, "silver");
  const s = {
    version: 1,
    preset: key,
    title: presets[key],
    camera,
    model,
    paper,
    room: null,
    gear: [k, r],
    next: 1,
  };
  let shot = "bust";
  switch (key) {
    case "rembrandt":
      Object.assign(k, { x: -3.4, y: 8.6, z: 8, mod: "square", size: 80, power: 100 });
      model.yaw = 0;
      camera.ev = 0.4;
      flat.finish = "black";
      s.gear = [k, flat];
      break;
    case "clamshell":
      Object.assign(k, { x: 0, y: 8.3, z: 8.2, mod: "dish", power: 47, boom: 3.3 });
      model.yaw = 0;
      s.gear = [k, b];
      break;
    case "split":
      Object.assign(k, { x: -4.2, y: 5.65, z: 5.3, mod: "strip" });
      model.yaw = 0;
      paper.color = "#44454a";
      flat.finish = "black";
      s.gear = [k, flat];
      break;
    case "cross":
      Object.assign(k, { x: -3, y: 5.2, z: 2.8, mod: "strip", power: 70 });
      r.power = 70;
      Object.assign(fill, { x: 0, y: 8.25, z: 10, power: 38, boom: -3.4 });
      model.yaw = 31;
      paper.color = "#363542";
      s.gear = [k, fill, r];
      shot = "three";
      break;
    case "warm":
      Object.assign(k, { kelvin: 3400, gel: "#ffc48a", mod: "softbox", power: 100 });
      Object.assign(r, { kelvin: 8900, gel: "#6aa5ff", power: 75, x: 2.7, z: 4.4 });
      paper.color = "#415683";
      model.pose = "stool";
      model.yaw = -26;
      break;
    case "white":
      Object.assign(k, { mod: "umbrella", power: 95 });
      paper.color = "#ffffff";
      Object.assign(r, {
        name: "Background light",
        x: 3,
        z: 3,
        mod: "softbox",
        track: false,
        yaw: -135,
        tilt: -9,
        power: 100,
      });
      s.gear = [k, fill, r];
      shot = "three";
      camera.lens = 55;
      break;
    case "floor":
      model.pose = "floor";
      model.yaw = 28;
      Object.assign(k, { y: 4.35, z: 8, power: 97 });
      paper.color = "#b8a89b";
      s.gear = [k, flat];
      shot = "full";
      camera.lens = 50;
      break;
    case "window":
      Object.assign(k, { mod: "blinds", x: -4.8, y: 7.15, z: 11.2, power: 100, kelvin: 4300, roll: 9 });
      camera.ev = 1;
      fill.power = 17;
      model.yaw = -24;
      s.gear = [k, fill];
      break;
    case "loop":
      Object.assign(k, { x: -2.6, y: 7.3, z: 9.4, mod: "softbox", power: 100 });
      Object.assign(r, { power: 22 });
      model.yaw = 6;
      s.gear = [k, r];
      break;
    case "butterfly":
      Object.assign(k, { x: 0, y: 8.5, z: 9, mod: "dish", power: 62, boom: 3.3 });
      Object.assign(r, { name: "Background light", x: 2.6, y: 2.6, z: 2.4, mod: "softbox", power: 34 });
      Object.assign(r, { track: false, yaw: -150, tilt: 24 });
      model.yaw = 0;
      paper.color = "#dad9d4";
      s.gear = [k, r];
      break;
    case "short":
      Object.assign(k, { x: 4.2, y: 6.9, z: 7.3, power: 100 });
      model.yaw = 32;
      paper.color = "#525256";
      flat.finish = "black";
      flat.x = -3.45;
      flat.yaw = 110;
      s.gear = [k, flat];
      break;
    case "silhouette":
      Object.assign(k, { name: "Background left", x: -3.6, y: 5.6, z: 3, mod: "softbox", power: 100 });
      Object.assign(r, { name: "Background right", x: 3.6, y: 5.6, z: 3, mod: "softbox", power: 100 });
      Object.assign(k, { track: false, yaw: 128, kelvin: 5600 });
      Object.assign(r, { track: false, yaw: -128, kelvin: 5600 });
      model.yaw = 78;
      camera.ev = -0.8;
      paper.color = "#ffffff";
      s.gear = [k, r];
      break;
    case "single":
      s.gear = [k];
      k.power = 100;
      model.yaw = 0;
      camera.lens = 50;
      shot = "full";
      break;
  }
  return frame(s, shot);
}
const originals = new Map();
export function isPristine(s) {
  if (!originals.has(s.preset)) originals.set(s.preset, JSON.stringify(setup(s.preset)));
  return JSON.stringify(s) === originals.get(s.preset);
}
// Kang et al. (2002) Planckian locus, then xyY to linear sRGB. Keep Y at
// unity so a change of source tint alone doesn't change its rated output.
export function temperature(k) {
  const t = 1000 / k;
  const x =
    k <= 4000
      ? ((-0.2661239 * t - 0.2343589) * t + 0.8776956) * t + 0.17991
      : ((-3.0258469 * t + 2.1070379) * t + 0.2226347) * t + 0.24039;
  const y =
    k <= 2222
      ? ((-1.1063814 * x - 1.3481102) * x + 2.18555832) * x - 0.20219683
      : k <= 4000
        ? ((-0.9549476 * x - 1.37418593) * x + 2.09137015) * x - 0.16748867
        : ((3.081758 * x - 5.8733867) * x + 3.75112997) * x - 0.37001483;
  const X = x / y,
    Z = (1 - x - y) / y;
  return V(
    3.24045 * X - 1.53714 - 0.49853 * Z,
    -0.96927 * X + 1.87601 + 0.04156 * Z,
    0.05564 * X - 0.20403 + 1.05723 * Z,
  ).clampScalar(0.001, Infinity);
}
// A source stores a full-power flux (lm for continuous, lm s for flash).
// The fallback efficacies are estimates. Keep the working buffer near 1
// by representing 20 lux seconds as one unit, and positions in feet.
export const metre = 1 / 0.3048,
  lightUnit = 20,
  meterConstant = 250;
export const fullOutput = (l) => l.output || (l.mode === "led" ? l.watts * 150 : l.ws * 22.5);
export function energy(l, c) {
  if (!l.enabled) return 0;
  const fraction = l.mode === "led" ? l.power / 100 / c.shutter : 2 ** -l.stops;
  return (fullOutput(l) * fraction * metre ** 2) / lightUnit;
}
export const meterAperture = (signal, iso) => Math.sqrt((signal * lightUnit * iso) / meterConstant);
// A diffuse grey card at the metered aperture returns its linear reflectance.
export const exposure = (c) => (Math.PI * 2 ** c.ev * (lightUnit * c.iso)) / (meterConstant * c.f ** 2);
export function emission(l, c) {
  const gel = new Color(l.gel);
  return temperature(l.kelvin)
    .multiply(V(gel.r, gel.g, gel.b))
    .multiplyScalar(energy(l, c));
}
export class History {
  constructor(s) {
    this.state = s;
    this.past = [];
    this.future = [];
    this.start = null;
  }
  begin() {
    this.start ??= structuredClone(this.state);
  }
  end() {
    const old = this.start;
    this.start = null;
    if (!old || JSON.stringify(old) === JSON.stringify(this.state)) return false;
    this.past.push(old);
    if (this.past.length > 120) this.past.shift();
    this.future = [];
    return true;
  }
  undo() {
    this.end();
    if (this.past.length) {
      this.future.push(this.state);
      this.state = this.past.pop();
    }
  }
  redo() {
    this.end();
    if (this.future.length) {
      this.past.push(this.state);
      this.state = this.future.pop();
    }
  }
  cancel() {
    if (this.start) this.state = this.start;
    this.start = null;
  }
}
