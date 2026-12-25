// Both the website renderer and the studio's deep links use these setups.
import { space, spaces } from "./spaces.js";
import { setup, constrain } from "./setup.js";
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
    outfit: "crew",
    skin: "#935940",
    hair: "#221b1a",
    yaw: -27,
  },
  short: {
    face: "square",
    build: "lean",
    hairstyle: "crop",
    outfit: "roll",
    skin: "#edb085",
    hair: "#775239",
    yaw: 16,
  },
  bob: {
    face: "round",
    build: "full",
    hairstyle: "bob",
    outfit: "sleeveless",
    skin: "#bf7956",
    hair: "#321e1b",
    yaw: -32,
  },
};
export function modelExample(key) {
  const [name, tone] = key.split("-");
  if (!Object.hasOwn(subjects, name) || !["black", "white"].includes(tone)) return null;
  const s = setup("soft");
  Object.assign(s.model, subjects[name], { suit: tone === "white" ? "#f6f4ef" : "#18171d" });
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
