// Both the website renderer and the studio's deep links use these setups.
import { space, spaces } from "./spaces.js";
import { aimAt, constrain, face, light, passive, rad, setup, V } from "./setup.js";
export function roomExample(key) {
  if (!Object.hasOwn(spaces, key) || key === "open") return null;
  const s = setup();
  s.room = space(key);
  s.title = spaces[key];
  s.paper.visible = !["loft", "home"].includes(key);
  s.paper.width = Math.min(11, s.room.width - 1);
  return constrain(s);
}
const subjects = {
  curls: {
    face: "heart",
    build: "athletic",
    hairstyle: "curly",
    skin: "#935940",
    hair: "#221b1a",
    yaw: -27,
  },
  short: {
    face: "square",
    build: "lean",
    hairstyle: "crop",
    skin: "#edb085",
    hair: "#775239",
    yaw: 16,
  },
  bob: {
    face: "round",
    build: "full",
    hairstyle: "bob",
    skin: "#bf7956",
    hair: "#321e1b",
    yaw: -32,
  },
};
export function modelExample(key) {
  const [name, tone] = key.split("-");
  if (!Object.hasOwn(subjects, name) || !["black", "white"].includes(tone)) return null;
  const s = setup("soft");
  Object.assign(s.model, subjects[name], { outfit: "crew", suit: tone === "white" ? "#f6f4ef" : "#18171d" });
  s.title = "Portrait study";
  s.paper.color = { curls: "#a27552", short: "#476178", bob: "#77716c" }[name];
  Object.assign(s.gear[0], { size: 78, watts: 480, power: 94, kelvin: 5050 });
  Object.assign(s.gear[1], { power: 64, kelvin: 6500 });
  if (name === "short") {
    s.gear[0].x *= -1;
    s.gear[1].x *= -1;
  }
  s.camera.z += 0.5;
  return constrain(s);
}

// Keep the key at the same distance from the face as it moves around the model.
export function firstLight({ angle = -48, gap = 5, flat = false, tall = false } = {}) {
  const s = setup();
  s.title = "First light";
  s.model.yaw = tall ? 0 : -14;
  const f = face(s);
  Object.assign(s.paper, { width: 32, length: 22, color: "#5d5c5e", z: s.model.z - gap });
  const key = light("key", "Key light", "softbox", 0, 7.2, 0, 100, 5200);
  Object.assign(key, {
    x: f.x + 5.4 * Math.sin(rad(angle)),
    z: f.z + 5.4 * Math.cos(rad(angle)),
    size: 90,
    watts: 520,
    // Keep the stand out of the shot when the light crosses the lens.
    boom: Math.abs(angle) < 24 ? (angle < 0 ? -2.7 : 2.7) : 0,
  });
  s.gear = [
    key,
    light("leftRim", "Left rim", "strip", -5, 6.2, 2.4, 34, 6500),
    light("rightRim", "Right rim", "strip", 5, 6.2, 2.4, 34, 6500),
  ];
  if (flat) {
    const panel = passive("flat", "flat", "Black V-flat", 3, 3.4, s.model.z, "black");
    panel.yaw = -90;
    panel.open = 150;
    s.gear.push(panel);
  }
  Object.assign(s.camera, { landscape: !tall, lens: 85, f: 5.6, ev: 0.85, x: 0, y: 5, z: tall ? 14.4 : 13 });
  aimAt(s.camera, tall ? V(0, 4.62, f.z) : V(-1.02, 4.86, f.z));
  return constrain(s);
}
