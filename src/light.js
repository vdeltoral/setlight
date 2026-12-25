import { Color } from "three";
import {
  axes,
  temperature,
  at,
  clamp,
  dimensions,
  exposure,
  face,
  meterAperture,
  V,
  Y,
  rad,
} from "./setup.js";
import { walls, back } from "./spaces.js";
import { finishes } from "./studio.js";
import { PASSES, source, daylight, sampleSource, directSignal } from "./emitters.js";
const PI = Math.PI;
const tint = (hex) => {
  const c = new Color(hex);
  return V(c.r, c.g, c.b);
};
// Sample both leaves of a hinged flat independently. Panel coordinates are
// also used for testing visibility between a source and a bounce point.
function surfaces(s, panels) {
  const out = [];
  function plane(center, n, r, w, h, color, finish = "white", disc = false, back) {
    out.push({
      center,
      n,
      r,
      u: n.clone().cross(r),
      w,
      h,
      color: tint(color),
      finish,
      disc,
      back: back && tint(back),
    });
  }
  for (const o of s.gear) {
    if (!o.enabled && o.type !== "light") continue;
    const { forward: n, right: r, up } = axes(o);
    if (o.type === "light") {
      const { width, height, sides } = dimensions(o);
      plane(at(o), n, r, width, height, 0);
      out.at(-1).aperture = sides;
    } else if (o.type === "flat") {
      for (const side of [-1, 1]) {
        const angle = -side * rad((180 - o.open) / 2);
        const right = r.clone().applyAxisAngle(up, angle);
        plane(
          at(o).addScaledVector(right, side * 1.5),
          n.clone().applyAxisAngle(up, angle),
          right,
          3,
          6.8,
          finishes[o.finish],
          o.finish,
          false,
          o.finish === "black" ? finishes.white : finishes.black,
        );
      }
    } else if (o.type === "flag") plane(at(o), n, r, 3, 4, finishes.black, "black");
    else plane(at(o), n, r, o.size / 12, o.size / 12, finishes[o.finish], o.finish, true);
  }
  // A small patch across the upper chest approximates the light the fabric
  // returns to the underside of the face. The mesh handles its own shadows.
  const torso = axes(s.model);
  const normal = torso.forward.clone().addScaledVector(Y, 0.74).normalize();
  const chest = face(s)
    .addScaledVector(Y, (-0.89 * s.model.height) / 5.83)
    .addScaledVector(torso.forward, 0.09);
  plane(chest, normal, torso.right, 1.12, 0.68, s.model.suit);
  out.at(-1).cloth = true;
  const p = s.paper;
  if (p.visible) {
    const { right, forward } = axes(p);
    plane(at(p).setY(p.y / 2), forward, right, p.width, p.y, p.color);
    plane(
      at(p)
        .setY(0)
        .addScaledVector(forward, p.length / 2),
      Y,
      right,
      p.width,
      p.length,
      p.color,
    );
  }
  for (const wall of panels) {
    plane(wall.center, wall.forward, wall.right, wall.width, wall.height, wall.color);
    out.at(-1).holes = wall.holes;
  }
  if (s.room) {
    const { width, length, height } = s.room;
    plane(V(0, height, back + length / 2), V(0, -1, 0), V(1, 0, 0), width, length, 0xd5d5d5);
    plane(V(0, -0.012, back + length / 2), Y, V(1, 0, 0), width, length, 0x666770);
  } else {
    // The open set still has a grey floor beyond the edges of the sweep.
    plane(at(s.model).setY(-0.012), Y, V(1, 0, 0), 26, 26, 0x666770);
  }
  return out;
}
function blocked(planes, from, to, ignore) {
  // This runs thousands of times per edit. Plain numbers avoid the garbage.
  const dx = to.x - from.x,
    dy = to.y - from.y,
    dz = to.z - from.z;
  for (const b of planes) {
    if (b === ignore || b.cloth) continue;
    const { center, n, r, u } = b;
    let ex = from.x - center.x,
      ey = from.y - center.y,
      ez = from.z - center.z;
    const t = -(ex * n.x + ey * n.y + ez * n.z) / (dx * n.x + dy * n.y + dz * n.z);
    if (!(t > 0.001 && t < 0.999)) continue;
    ex += dx * t;
    ey += dy * t;
    ez += dz * t;
    const x = (2 * (ex * r.x + ey * r.y + ez * r.z)) / b.w,
      y = (2 * (ex * u.x + ey * u.y + ez * u.z)) / b.h;
    if (Math.max(Math.abs(x), Math.abs(y)) > 1) continue;
    if (b.disc && x * x + y * y > 1) continue;
    if (b.aperture > 4) {
      const step = (2 * PI) / b.aperture,
        a = Math.round(Math.atan2(y, x) / step) * step;
      if (x * Math.cos(a) + y * Math.sin(a) > Math.cos(step / 2)) continue;
    }
    return true;
  }
  return false;
}
function reflected(lights, planes, target) {
  if (!lights.length) return [];
  const bins = Array.from({ length: PASSES }, () => ({ points: [], weight: 0 }));
  const paths = [];
  const origins = lights.map((s) => {
    s.bounces = Array.from({ length: PASSES }, () => []);
    return Array.from({ length: PASSES }, (_, i) => sampleSource(s, i).position);
  });
  const neck = target.clone().addScaledVector(Y, -0.6);
  for (const b of planes) {
    if (b.aperture) continue;
    const shiny = b.finish === "gold" || b.finish === "silver";
    // A metallic reflector can direct most of its light at the face from
    // a small part of its surface. Sample one point per annulus per pass.
    const count = shiny ? 8 * PASSES : PASSES;
    const area = (b.w * b.h * (b.disc ? PI / 4 : 1)) / count;
    for (let sample = 0; sample < count; sample++) {
      const i = sample % PASSES,
        bin = bins[i];
      const j = ((i * 53 + 17) % PASSES) + sample - i;
      const a = j * 2.39996,
        d = 0.5 * Math.sqrt((j + 0.5) / count);
      const x = b.disc ? Math.cos(a) * d : (j + 0.5) / count - 0.5;
      const y = b.disc ? Math.sin(a) * d : ((j * 0.618034 + 0.32) % 1) - 0.5;
      if (
        b.holes?.some(
          (h) =>
            h.kind !== "door" &&
            Math.abs(h.x - x * b.w) < h.width / 2 &&
            Math.abs(h.y - y * b.h) < h.height / 2,
        )
      )
        continue;
      const pos = b.center
        .clone()
        .addScaledVector(b.r, x * b.w)
        .addScaledVector(b.u, y * b.h);
      for (const [index, light] of lights.entries()) {
        const from = origins[index][i];
        const incident = pos.clone().sub(from).normalize();
        const k = -incident.dot(b.n);
        if ((k <= 0 && !b.back) || blocked(planes, from, pos, b)) continue;
        const normal = k < 0 ? b.n.clone().negate() : b.n;
        const power = light
          .flux(pos, from)
          .multiply(k < 0 ? b.back : b.color)
          .multiplyScalar((Math.abs(k) * area) / PI);
        if (power.lengthSq() <= 0) continue;
        const p = pos.clone().addScaledVector(normal, 0.085);
        const n = shiny ? incident.reflect(normal) : normal;
        // A silver or gold panel sends much of its energy into a narrow lobe.
        // Sample the rays reaching the portrait more often, compensating below.
        let score = power.length() / (4 + p.distanceToSquared(target));
        if (shiny) {
          const lobeAt = (pt) => Math.max(0, pt.clone().sub(p).normalize().dot(n)) ** 18;
          score *= 0.4 + 4.75 * (lobeAt(target) + lobeAt(neck));
        }
        bin.weight += score;
        const path = {
          p,
          n,
          normal,
          power,
          lobe: shiny ? 18 : 1,
          radiusSq: area / PI,
          cloth: !!b.cloth,
          score,
          limit: bin.weight,
          index,
        };
        bin.points.push(path);
        paths.push(path);
      }
    }
  }
  // Stratify by pass so moving a reflector never batches the brightest
  // paths in a single preview frame. An entirely dark pass contributes zero.
  for (const [i, { points, weight }] of bins.entries()) {
    if (!points.length) continue;
    const offset = (i * 0.41421356237 + 0.39) % 1;
    for (let k = 0; k < 2; k++) {
      const sample = ((k + offset) / 2) * weight;
      const b = points.find((p) => p.limit >= sample);
      const r = (Math.abs(b.n.y) > 0.9 ? V(1, 0, 0) : Y.clone()).cross(b.n).normalize();
      const result = {
        ...b,
        r,
        u: b.n.clone().cross(r),
        power: b.power.clone().multiplyScalar((PASSES * weight) / b.score),
      };
      // Reuse the exact source shadow map for the first leg of this path.
      lights[b.index].bounces[i].push(result);
    }
  }
  // A single meter position can afford the entire quadrature.
  return paths;
}
export function illuminate(s) {
  const sources = s.gear
    .filter((l) => l.type === "light" && l.enabled)
    .map((l) => source(l, s))
    .filter((l) => l.glow.lengthSq() > 0);
  const room = walls(s.room);
  for (const wall of room) {
    const l = daylight(s, wall);
    if (l) sources.push(l);
  }
  const { iso } = s.camera;
  const panels = surfaces(s, room),
    target = face(s),
    bounces = reflected(sources, panels, target);
  return {
    sources,
    bounces,
    balance: V(1, 1, 1).divide(temperature(s.camera.wb)),
    exposure: exposure(s.camera),
    readings: () =>
      sources.map((light) => {
        const signal = directSignal(light, target, (from, to) => blocked(panels, from, to));
        return { name: light.name, signal, aperture: meterAperture(signal, iso) };
      }),
    incident: () => incident(sources, bounces, panels, target, at(s.camera).sub(target).normalize()),
  };
}
const luma = V(0.2126, 0.7152, 0.0722);
// Auto exposure uses a camera-facing dome. Project each incoming ray
// separately, particularly for windows that extend behind the subject.
function incident(sources, bounces, planes, target, view) {
  const sum = V();
  const response = (dir) => clamp((1 - dir.dot(view)) / 2, 0, 1);
  for (const light of sources) {
    for (let i = 0; i < PASSES; i++) {
      const p = sampleSource(light, i).position;
      if (blocked(planes, p, target)) continue;
      sum.addScaledVector(light.flux(target, p), response(target.clone().sub(p).normalize()) / PASSES);
    }
  }
  for (const b of bounces) {
    const dir = target.clone().sub(b.p);
    const d2 = dir.lengthSq();
    dir.normalize();
    const k = (Math.max(0, dir.dot(b.n)) ** b.lobe * (b.lobe + 1)) / 2;
    if (k && dir.dot(b.normal) > 0 && !blocked(planes, b.p, target))
      sum.addScaledVector(b.power, (response(dir) * k) / (d2 + b.radiusSq));
  }
  return sum.dot(luma);
}
export function meteredEV(s) {
  const light = illuminate(s).incident() * exposure({ ...s.camera, ev: 0 });
  if (!(light > 0)) return null;
  return clamp(Math.round(10 * Math.log2(PI / light)) / 10, -5, 5);
}
