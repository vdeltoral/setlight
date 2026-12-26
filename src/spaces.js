// Local wall coordinates run left to right as seen from inside the room.
// The original paper roll is at z=0. Leave space for the stands behind it.
import { Vector3 } from "three";
const v = (...xyz) => new Vector3(...xyz);
export const sides = { back: "Back", left: "Left", right: "Right", front: "Front" };
export const paints = {
  white: "#ecebe5",
  beige: "#d7bf9e",
  grey: "#9b9c9d",
  charcoal: "#404045",
  black: "#202124",
};
export const levels = { low: "Low", middle: "Middle", high: "High" };
export const openings = {
  wall: "Solid wall",
  small: "Small window",
  standard: "Standard window",
  full: "Floor-to-ceiling",
  door: "Closed door",
};
export const spaces = {
  open: "Open set",
  home: "Home studio",
  loft: "Airy Studio",
  white: "White studio",
  black: "Blackout studio",
};
export const directions = {
  0: "North",
  45: "Northeast",
  90: "East",
  135: "Southeast",
  180: "South",
  225: "Southwest",
  270: "West",
  315: "Northwest",
};
export const bounds = {
  width: [6, 80],
  length: [8, 100],
  height: [7, 32],
  daylight: [0, 100],
  time: [0, 1439],
  clouds: [0, 100],
};
// Rooms saved before the weather could change had an overcast sky at noon.
const climate = { time: 720, clouds: 100, facing: 270 };
export const hasWindows = (room) =>
  Object.values(room?.walls ?? {}).some(({ slots }) => slots.some((t) => t !== "wall" && t !== "door"));
export const back = -2;
export const GLASS = 0.035; // how far the glass stands in front of the wall
export const span = (room, side) => (["back", "front"].includes(side) ? room.width : room.length);
export const bays = (room, side) => Math.max(2, Math.min(16, Math.round(span(room, side) / 5)));

export function space(key) {
  if (key === "open") return null;
  const [width, length, height, paint] = {
    home: [12, 18, 9, "beige"],
    loft: [30, 40, 10.67, "white"],
    white: [20, 26, 12, "white"],
    black: [22, 30, 14, "charcoal"],
  }[key];
  const room = { preset: key, width, length, height, daylight: 65, ...climate, walls: {} };
  for (const side of Object.keys(sides)) {
    const slots = Array.from({ length: bays(room, side) }, (_, i) => {
      if (key === "loft" && ["back", "left"].includes(side) && i < bays(room, side) - 1) return "full";
      if (key === "home" && side === "left" && i === 1) return "standard";
      if (side === "front" && i === 0) return "door";
      return "wall";
    });
    room.walls[side] = { paint, slots, levels: slots.map(() => "middle") };
  }
  return room;
}

export function validateSpace(data) {
  if (data == null) return null;
  const check = (ok) => {
    if (!ok) throw new Error("Invalid studio");
  };
  check(typeof data.preset === "string" && Object.hasOwn(spaces, data.preset) && data.preset !== "open");
  const out = { preset: data.preset, walls: {} };
  for (const [key, [min, max]] of Object.entries(bounds)) {
    const v = data[key] ?? climate[key];
    check(Number.isFinite(v) && v >= min && v <= max);
    out[key] = v;
  }
  out.facing = data.facing ?? climate.facing;
  check(typeof out.facing === "number" && Object.hasOwn(directions, out.facing));
  for (const side of Object.keys(sides)) {
    const { paint, slots } = data.walls[side];
    check(typeof paint === "string" && Object.hasOwn(paints, paint));
    check(
      Array.isArray(slots) &&
        slots.length >= 2 &&
        slots.length <= 16 &&
        slots.every((t) => typeof t === "string" && Object.hasOwn(openings, t)),
    );
    const rows = data.walls[side].levels ?? slots.map(() => "middle");
    check(
      Array.isArray(rows) &&
        rows.length === slots.length &&
        rows.every((t) => typeof t === "string" && Object.hasOwn(levels, t)),
    );
    out.walls[side] = { paint, slots: [...slots], levels: [...rows] };
  }
  return out;
}
export function walls(room) {
  if (!room) return [];
  const { width, length, height } = room,
    z = back + length / 2;
  return Object.entries({
    back: [0, back, 0],
    left: [-width / 2, z, Math.PI / 2],
    right: [width / 2, z, -Math.PI / 2],
    front: [0, back + length, Math.PI],
  }).map(([side, [x, z, yaw]]) => {
    const { slots, paint } = room.walls[side],
      w = span(room, side),
      step = w / slots.length;
    const center = v(x, height / 2, z),
      forward = v(Math.sin(yaw), 0, Math.cos(yaw)),
      right = v(forward.z, 0, -forward.x);
    const holes = [];
    slots.forEach((kind, i) => {
      if (kind === "wall") return;
      const door = kind === "door",
        full = kind === "full",
        small = kind === "small";
      const width = Math.min(step - 0.12, door ? 3 : small ? 2.4 : full ? step * 0.96 : 4);
      const h = Math.min(height - 0.18, door ? 6.8 : full ? height - 0.24 : small ? 2.2 : 4.2);
      const row = room.walls[side].levels[i];
      const offset = row === "low" ? -1 : row === "high" ? 1 : 0;
      const x = (i + 0.5) * step - w / 2,
        y = door ? (h - height) / 2 : full ? 0 : offset * (height - h) * 0.4;
      holes.push({
        bay: i,
        kind,
        x,
        y,
        width,
        height: h,
        position: center
          .clone()
          .addScaledVector(right, x)
          .add(v(0, y, 0)),
      });
    });
    return {
      side,
      center,
      forward,
      right,
      yaw,
      width: w,
      height,
      bays: slots.length,
      holes,
      color: paints[paint],
    };
  });
}

// How many panes a window has, across and down.
export const paneGrid = (width, height) => [width > 3 ? 2 : 1, Math.max(1, Math.round(height / 3.5))];
// Share the clear glass dimensions with the emitter, including the frame
// and the bars between panes. Coordinates are local to the wall.
export function panes(wall) {
  const glass = [];
  for (const { x, y, width, height, kind } of wall.holes) {
    if (kind === "door") continue;
    const [nx, ny] = paneGrid(width, height);
    const w = (width - 0.1 - (nx - 1) * 0.055) / nx;
    const h = (height - 0.1 - (ny - 1) * 0.055) / ny;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const px = x + (i - (nx - 1) / 2) * (w + 0.055),
          py = y + (j - (ny - 1) / 2) * (h + 0.055);
        glass.push({
          x: px,
          y: py,
          width: w,
          height: h,
          position: wall.center
            .clone()
            .addScaledVector(wall.right, px)
            .addScaledVector(wall.forward, GLASS)
            .add(v(0, py, 0)),
        });
      }
  }
  return glass;
}
