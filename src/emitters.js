import { MathUtils } from "three";
import {
  at,
  axes,
  dimensions,
  emission,
  focusDistance,
  fullOutput,
  lightUnit,
  meterAperture,
  metre,
  rad,
  temperature,
  V,
  Y,
} from "./setup.js";
import { panes, sides } from "./spaces.js";

const { smoothstep } = MathUtils;
const PI = Math.PI,
  tau = 2 * PI;
export const PASSES = 128;
const luma = V(0.2126, 0.7152, 0.0722);

// Both the incident meter and the photograph integrate these same points.
export const sampleSource = (s, i) =>
  s.sample(i, (i * 0.7548776662466927 + 0.31) % 1, (i * 0.5698402909980532 + 0.17) % 1);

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
  float edge(float d, float w){ return 1. - smoothstep(-w, w, d); }
  float cookie(int g, vec2 p){
    if(g == 1) return edge(abs(p.y) - .011, .003) * edge(abs(p.x) - .16, .004);
    if(g == 2){ float a = p.x*-.17 + p.y; float s = abs(fract(a/.062) - .5)*.062; return edge(s - .0145, .003) * edge(max(abs(p.x) - .3, abs(p.y) - .3), .004); }
    return edge(length(p) - .15, .003);
  }
  float distribution(float cosine, vec2 cone, int kind){
    float skirt = smoothstep(cone.x, cone.y, cosine);
    return kind == 0 ? cosine * skirt : skirt;
  }`;

export const minDistanceSq = 0.0001;
function flux(p, from = this.position) {
  const dir = p.clone().sub(from),
    d2 = dir.lengthSq(),
    angle = dir.normalize().dot(this.forward);
  let k = smoothstep(angle, ...this.cone);
  if (!this.kind) k *= angle;
  if (this.gobo && k > 0) {
    const offset = from.clone().sub(this.position).divideScalar(this.focus);
    const uv = dir.divideScalar(angle).add(offset).multiplyScalar(this.goboScale);
    k *= cookie(this.gobo, uv.dot(this.right), uv.dot(this.up));
  }
  return this.intensity.clone().multiplyScalar(k / Math.max(minDistanceSq, d2));
}

export function source(l, s) {
  const position = at(l),
    basis = axes(l),
    { right, up } = basis;
  const { width, height, sides, cone, gobo, goboScale = 1, eff } = dimensions(l);
  const beam = cone ? cone.map((v) => Math.cos(rad(v))) : [0.2, 0.32];
  // Integrate smoothstep in solid angle. A diffuser has a second cosine
  // factor from its projected area. A gobo absorbs light after the lens.
  const [a, b] = beam,
    mid = (a + b) / 2;
  const integral = cone ? tau * (1 - mid) : PI * (1 - mid * mid - (b - a) ** 2 / 20);
  const intensity = emission(l, s.camera).multiplyScalar(eff / integral);
  const area = width * height * (sides === 4 ? 1 : (sides * Math.sin(tau / sides)) / 8);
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
    spread: cone ? 2 * cone[0] + 4 : 158,
    area,
    glow: intensity.clone().divideScalar(area),
    intensity,
    flux,
    sample(i, u, v) {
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
      return {
        position: position
          .clone()
          .addScaledVector(right, (x * width) / 2)
          .addScaledVector(up, (y * height) / 2),
        intensity,
      };
    },
  };
}

export function directSignal(light, target, blocked) {
  const normal = target.clone().sub(light.position).normalize();
  const sum = V();
  for (let i = 0; i < PASSES; i++) {
    const p = sampleSource(light, i).position;
    if (blocked?.(p, target)) continue;
    const cos = target.clone().sub(p).normalize().dot(normal);
    sum.addScaledVector(light.flux(target, p), Math.max(0, cos) / PASSES);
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

// A window bank has constant radiance. More glass increases the solid
// angle at the subject without increasing the brightness of each pane.
export function daylight(s, wall) {
  const windows = panes(wall);
  const area = windows.reduce((n, h) => n + h.width * h.height, 0);
  if (!area || !s.room.daylight) return null;
  const { right, forward } = wall;
  const position = V();
  for (const h of windows) position.addScaledVector(h.position, (h.width * h.height) / area);
  const glow = temperature(6700).multiplyScalar((0.012 * s.room.daylight * 125) / s.camera.shutter);
  const intensity = glow.clone().multiplyScalar(area);
  return {
    wall: wall.side,
    name: sides[wall.side] + " windows",
    position,
    right,
    forward,
    up: Y,
    kind: 0,
    cone: [0.12, 0.2],
    spread: 168,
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
            intensity,
          };
        a -= size;
      }
    },
  };
}
