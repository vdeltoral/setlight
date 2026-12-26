import { MathUtils } from "three";
import {
  at,
  axes,
  deg,
  dimensions,
  emission,
  focusDistance,
  fullOutput,
  lightUnit,
  meterAperture,
  metre,
  rad,
  V,
  Y,
} from "./setup.js";
import { panes, sides, back } from "./spaces.js";
import { weather, sunlit, sunAxes, roomSphere, SUN_RADIUS } from "./weather.js";

const { smoothstep } = MathUtils;
const PI = Math.PI,
  tau = 2 * PI;
export const PASSES = 128;
// Bounced light starts this far above its surface, which must not shade itself.
// On the model it stays low enough to fit between an arm and the chest.
export const LIFT = 0.085,
  SKIN_LIFT = 0.03;
const RINGS = 32;
const luma = V(0.2126, 0.7152, 0.0722),
  WHITE = V(1, 1, 1);

// Relative brightness across the front of a modifier. The diffuser of a
// softbox is hottest over the tube, and a dish hides its tube behind a plate.
const uniform = [0, 0, 1, 0];
function brightness([fall, core, radius, plate], x, y) {
  const d = x * x + y * y;
  if (d < plate * plate) return 0.1;
  return 1 - fall * Math.min(d, 1) + core * Math.exp(-d / (radius * radius));
}
// Light travelling down through a window left the sky, whose brightness
// changes with height. Light travelling up left the ground.
const outlook = (ground, rise) => ground.clone().lerp(WHITE, smoothstep(-rise, -0.06, 0.06));
// Both the incident meter and the photograph integrate these same points.
export const sampleSource = (s, i) =>
  s.sample(i, (i * 0.7548776662466927 + 0.31) % 1, (i * 0.5698402909980532 + 0.17) % 1);

// A few points that stand for the whole light, each in the middle of an equal
// share of it: rings for a round front, rows and columns for a square one.
export function spots(s, n) {
  const list = [];
  if (s.round) {
    const inner = n < 5 ? 0 : n < 10 ? 1 : Math.round(n / 3.5);
    // Match the spread of the full disc: half of it lies beyond 0.71 of the radius.
    const near = inner > 1 ? 0.13 : 0,
      far = ((n - 1) / 2 - inner * near) / (n - inner);
    for (let k = 0; k < n; k++)
      list.push(k < inner ? [near, k / inner] : [far, (k - inner + 0.5) / (n - inner)]);
  } else {
    const shape = s.extent ? s.extent[0] / s.extent[1] : 2;
    let columns = 1;
    for (let c = 1; c <= n; c++)
      if (
        n % c === 0 &&
        Math.abs(Math.log((c * c) / n / shape)) < Math.abs(Math.log((columns * columns) / n / shape))
      )
        columns = c;
    const rows = n / columns;
    for (let k = 0; k < n; k++)
      list.push([((k % columns) + 0.5) / columns, (Math.floor(k / columns) + 0.5) / rows]);
  }
  const points = list.map(([u, v], k) => s.sample(k, u, v)).filter(Boolean);
  const total = points.reduce((sum, p) => sum + p.weight, 0);
  return points.map((p) => ({ ...p, weight: p.weight / total }));
}

// A fabric grid is a sheet of square black cells. The walls hide more of the
// diffuser as the angle grows, separately in each direction. Its rating is
// the full angle between the points where half of the light gets through.
// "limit" is the slope at which a cell closes. The edges cost a tenth.
const louver = (x, y, limit) =>
  limit ? 0.9 * Math.max(0, 1 - Math.abs(x) / limit) * Math.max(0, 1 - Math.abs(y) / limit) : 1;
export const gridLimit = (l) => (l.grid ? 2 * Math.tan(rad(l.grid / 2)) : 0);
const edge = (d, w) => 1 - smoothstep(d, -w, w);
function cookie(g, x, y) {
  if (g === 1) return edge(Math.abs(y) - 0.011, 0.003) * edge(Math.abs(x) - 0.16, 0.004);
  if (g === 2) {
    const f = (y - 0.17 * x) / 0.062;
    return (
      edge(Math.abs(f - Math.floor(f) - 0.5) * 0.062 - 0.0145, 0.003) *
      edge(Math.max(Math.abs(x), Math.abs(y)) - 0.3, 0.004)
    );
  }
  return edge(Math.hypot(x, y) - 0.15, 0.003);
}
export const emissionGLSL = `
  uniform float gradient; uniform vec3 ground;
  float edge(float d, float w){ return 1. - smoothstep(-w, w, d); }
  float cookie(int g, vec2 p){
    if(g == 1) return edge(abs(p.y) - .011, .003) * edge(abs(p.x) - .16, .004);
    if(g == 2){ float a = p.x*-.17 + p.y; float s = abs(fract(a/.062) - .5)*.062; return edge(s - .0145, .003) * edge(max(abs(p.x) - .3, abs(p.y) - .3), .004); }
    return edge(length(p) - .15, .003);
  }
  float louver(vec2 slope, float limit){
    if(limit <= 0.) return 1.;
    vec2 open = max(vec2(0.), 1.-abs(slope)/limit);
    return .9*open.x*open.y;
  }
  float brightness(vec4 shape, vec2 p){
    float d = dot(p,p);
    if(d < shape.w*shape.w) return .1;
    return 1. - shape.x*min(d,1.) + shape.y*exp(-d/(shape.z*shape.z));
  }
  // rise: the vertical part of the unit direction the light travels in.
  float distribution(float cosine, float rise, vec2 cone, int kind){
    float skirt = smoothstep(cone.x, cone.y, cosine);
    if(kind == 1) return skirt;
    if(kind == 2) skirt *= 1.+gradient*max(0.,-rise);
    return cosine * skirt;
  }
  vec3 outlook(float rise, int kind){
    return kind == 2 ? mix(ground, vec3(1.), smoothstep(-.06,.06,-rise)) : vec3(1.);
  }`;

export const minDistanceSq = 0.0001;
function flux(p, from = this.position, weight = 1) {
  const dir = p.clone().sub(from),
    d2 = dir.lengthSq(),
    angle = dir.normalize().dot(this.forward),
    rise = dir.y;
  let k = smoothstep(angle, ...this.cone);
  if (this.kind !== 1) k *= angle;
  if (this.kind === 2) k *= 1 + this.gradient * Math.max(0, -dir.y);
  if (this.grid && k > 0) k *= louver(dir.dot(this.right) / angle, dir.dot(this.up) / angle, this.grid);
  if (this.gobo && k > 0) {
    const offset = from.clone().sub(this.position).divideScalar(this.focus);
    const uv = dir.divideScalar(angle).add(offset).multiplyScalar(this.goboScale);
    k *= cookie(this.gobo, uv.dot(this.right), uv.dot(this.up));
  }
  const light = this.intensity.clone().multiplyScalar((weight * k) / Math.max(minDistanceSq, d2));
  return this.kind === 2 ? light.multiply(outlook(this.ground, rise)) : light;
}

export function source(l, s) {
  const position = at(l),
    basis = axes(l),
    { right, up } = basis;
  const { width, height, sides, cone, gobo, goboScale = 1, eff, bright = uniform } = dimensions(l);
  const beam = cone ? cone.map((v) => Math.cos(rad(v))) : [0.2, 0.32];
  // Integrate smoothstep in solid angle. A diffuser has a second cosine
  // factor from its projected area. A gobo absorbs light after the lens.
  const [a, b] = beam,
    mid = (a + b) / 2;
  const integral = cone ? tau * (1 - mid) : PI * (1 - mid * mid - (b - a) ** 2 / 20);
  const intensity = emission(l, s.camera).multiplyScalar(eff / integral);
  const grid = gridLimit(l);
  const area = width * height * (sides === 4 ? 1 : (sides * Math.sin(tau / sides)) / 8);
  const point = (i, u, v) => {
    let x = 2 * u - 1,
      y = 2 * v - 1;
    if (sides !== 4) {
      // Equal-area triangles meet at the centre. Uniform polar angles
      // would oversample the flats and underrepresent the corners.
      const sector = Math.floor(v * sides),
        angle = (sector * tau) / sides;
      const r = Math.sqrt(u),
        along = (2 * (v * sides - sector) - 1) * Math.sin(PI / sides);
      const across = Math.cos(PI / sides);
      x = r * (across * Math.cos(angle) - along * Math.sin(angle));
      y = r * (across * Math.sin(angle) + along * Math.cos(angle));
    }
    return [x, y];
  };
  // Pick more points where the front is bright, so that every pass carries
  // nearly the same light. The rings have equal areas, from the centre out.
  const rings = Array.from({ length: RINGS }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / RINGS);
    let sum = 0;
    for (let j = 0; j < 8; j++) {
      const [x, y] = point(0, 1, (j + 0.5) / 8);
      sum += brightness(bright, x * r, y * r) / 8;
    }
    return sum;
  });
  const total = rings.reduce((a, b) => a + b);
  const level = RINGS / total;
  const pick = (i, u, v) => {
    let [x, y] = point(i, u, v);
    const ring = sides === 4 ? Math.max(x * x, y * y) : u;
    let k = 0,
      rest = ring * total;
    while (k < RINGS - 1 && rest > rings[k]) rest -= rings[k++];
    const scale = Math.sqrt((k + Math.min(1, rest / rings[k])) / RINGS / Math.max(ring, 1e-9));
    x *= scale;
    y *= scale;
    return [x, y, brightness(bright, x, y) / rings[k]];
  };
  // Scale by the mean over the same points, so that the shape of the
  // hot centre never changes the total output.
  let sum = 0;
  for (let i = 0; i < PASSES; i++) sum += sampleSource({ sample: pick }, i)[2];
  return {
    id: l.id,
    name: l.name,
    position,
    ...basis,
    kind: cone ? 1 : 0,
    cone: beam,
    gobo,
    goboScale,
    focus: gobo ? focusDistance(s, l) : 0,
    grid,
    spread: cone ? 2 * cone[0] + 4 : grid ? Math.min(158, 2 * deg(Math.atan(grid)) + 4) : 158,
    area,
    glow: intensity.clone().divideScalar(area),
    bright,
    level,
    extent: [width / 2, height / 2],
    round: sides !== 4,
    intensity,
    flux,
    sample(i, u, v) {
      const [x, y, share] = pick(i, u, v);
      return {
        position: position
          .clone()
          .addScaledVector(right, (x * width) / 2)
          .addScaledVector(up, (y * height) / 2),
        weight: (share * PASSES) / sum,
      };
    },
  };
}

export function directSignal(light, target, blocked) {
  const normal = target.clone().sub(light.position).normalize();
  const sum = V();
  for (let i = 0; i < PASSES; i++) {
    const { position: p, weight } = sampleSource(light, i);
    if (blocked?.(p, target)) continue;
    const cos = target.clone().sub(p).normalize().dot(normal);
    sum.addScaledVector(light.flux(target, p, weight), Math.max(0, cos) / PASSES);
  }
  return sum.dot(luma);
}

// A flat incident meter, on axis and one metre from the modifier face.
// Integrate the whole aperture here too. A large softbox at one metre
// cannot be calibrated as a point source at its centre.
export function fullReading(l) {
  const test = { ...l, enabled: true, power: 100, stops: 0, gel: "#ffffff" };
  const lamp = source(test, { camera: { shutter: 1 } });
  const target = lamp.position.clone().addScaledVector(lamp.forward, metre);
  const signal = directSignal(lamp, target);
  return l.mode === "led" ? signal * lightUnit : meterAperture(signal, 100);
}
export function setFullReading(l, value) {
  // Repeated edits must not compound rounding from the last reading.
  const rated = { ...l, output: 0 };
  const ratio = value / fullReading(rated);
  l.output = fullOutput(rated) * (l.mode === "led" ? ratio : ratio * ratio);
}

// "Daylight" is the share that the glass, shades and film let through.
const windowLevel = (s) => s.room.daylight / 100 / lightUnit / s.camera.shutter;
// The sun in the frame is far beyond white. Cap it to protect the sum.
const disc = (sun, level) => {
  const glow = sun.clone().multiplyScalar(level / (PI * SUN_RADIUS ** 2));
  return glow.multiplyScalar(Math.min(1, 4000 / Math.max(glow.x, glow.y, glow.z)));
};
// A window bank has constant radiance. More glass increases the solid
// angle at the subject without increasing the brightness of each pane.
export function daylight(s, wall, sky = weather(s.room)) {
  const windows = panes(wall);
  const area = windows.reduce((n, h) => n + h.width * h.height, 0);
  if (!area || !s.room.daylight) return null;
  const rows = new Set(windows.map((h) => h.y)).size;
  const { right, forward } = wall;
  const position = V();
  for (const h of windows) position.addScaledVector(h.position, (h.width * h.height) / area);
  const level = windowLevel(s),
    glow = sky.horizon.clone().multiplyScalar(level * (1 - sky.aureole * forward.dot(sky.direction)));
  if (glow.dot(luma) * s.camera.shutter < 1e-3) return null;
  const intensity = glow.clone().multiplyScalar(area);
  return {
    wall: wall.side,
    name: sides[wall.side] + " windows",
    position,
    right,
    forward,
    up: Y,
    kind: 2,
    cone: [0.12, 0.2],
    spread: 168,
    gradient: sky.gradient,
    // The shape of the bank spreads the few points of a live preview along it.
    extent: [area / windows[0].height / rows / 2, (windows[0].height * rows) / 2],
    ground: sky.ground.clone().multiplyScalar(level).divide(glow),
    sun: sky.beam > 0 && { direction: sky.direction, glow: disc(sky.sun, level) },
    area,
    glow,
    intensity,
    flux,
    sample(i, u, v) {
      let a = u * area;
      for (const h of windows) {
        const size = h.width * h.height;
        if (a <= size || h === windows.at(-1))
          return {
            position: h.position
              .clone()
              .addScaledVector(right, (a / size - 0.5) * h.width)
              .addScaledVector(Y, (v - 0.5) * h.height),
            weight: 1,
          };
        a -= size;
      }
    },
  };
}

// The sun is a disc so far away that its rays are parallel. Its light has the
// same strength anywhere it gets through the glass.
const FAR = 1000;
export function sunlight(s, panels, sky = weather(s.room)) {
  const walls = sunlit(panels, sky.direction).map((wall) => ({
    wall,
    glass: panes(wall),
    cos: -wall.forward.dot(sky.direction),
  }));
  const banks = walls.filter(({ glass }) => glass.length);
  const intensity = sky.sun.clone().multiplyScalar(windowLevel(s));
  if (!banks.length || !(intensity.dot(luma) > 0)) return null;
  const { center, radius } = roomSphere(s.room, back),
    basis = sunAxes(sky.direction),
    position = center.clone().addScaledVector(sky.direction, FAR),
    size = FAR * Math.tan(SUN_RADIUS),
    area = PI * size * size;
  // Where the line from a point toward the sun leaves through the glass.
  const entry = (p, from = position) => {
    const dir = from.clone().sub(p).normalize();
    for (const { wall, glass } of banks) {
      const q = glass[0].position.clone().sub(p),
        t = q.dot(wall.forward) / dir.dot(wall.forward);
      if (!(t > 0)) continue;
      const hit = p.clone().addScaledVector(dir, t),
        x = hit.clone().sub(wall.center).dot(wall.right),
        y = hit.y - wall.center.y;
      if (glass.some((g) => Math.abs(g.x - x) < g.width / 2 && Math.abs(g.y - y) < g.height / 2)) return hit;
    }
    return null;
  };
  // Equal shares of the beam, from the glass into the room.
  const shares = banks.flatMap(({ glass, wall, cos }) =>
    glass.map((g) => ({ ...g, wall, beam: g.width * g.height * cos })),
  );
  const beam = shares.reduce((sum, g) => sum + g.beam, 0);
  const enter = (u, v) => {
    let a = u * beam;
    const g = shares.find((g) => (a -= g.beam) <= 0) || shares.at(-1);
    return g.position
      .clone()
      .addScaledVector(g.wall.right, (Math.min(0, a) / g.beam + 0.5) * g.width)
      .addScaledVector(Y, (v - 0.5) * g.height);
  };
  return {
    name: "Sun",
    kind: 4,
    position,
    ...basis,
    cone: [0, 0.1],
    spread: 2 * deg(Math.asin((radius + 2 * size) / FAR)),
    near: FAR - radius - size,
    far: FAR + radius + size,
    round: true,
    area,
    beam,
    enter,
    entry,
    banks,
    intensity,
    glow: intensity.clone().divideScalar(area),
    flux(p, from = position, weight = 1) {
      return entry(p, from) ? intensity.clone().multiplyScalar(weight) : V();
    },
    sample(i, u, v) {
      const r = size * Math.sqrt(u);
      return {
        position: position
          .clone()
          .addScaledVector(basis.right, r * Math.cos(tau * v))
          .addScaledVector(basis.up, r * Math.sin(tau * v)),
        weight: 1,
        parallel: true,
      };
    },
  };
}
