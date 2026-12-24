import { Color, MathUtils } from "three";
import {
  axes,
  at,
  clamp,
  dimensions,
  emission,
  exposure,
  face,
  focusDistance,
  setup,
  V,
  Y,
  rad,
} from "./setup.js";
import { finishes } from "./studio.js";
import { cookie, PASSES } from "./engine.js";
const { smoothstep } = MathUtils;
const PI = Math.PI,
  tau = 2 * PI;
const tint = (hex) => {
  const c = new Color(hex);
  return V(c.r, c.g, c.b);
};
function source(l, s) {
  const position = at(l),
    basis = axes(l),
    { right, up, forward } = basis;
  const { width, height, sides, cone, gobo, goboScale = 1, eff } = dimensions(l);
  const output = cone ? eff / (tau * (1 - Math.cos(rad((cone[0] + cone[1]) / 2)))) : eff / PI;
  const intensity = emission(l, s.camera).multiplyScalar(output);
  const focus = gobo ? focusDistance(s, l) : 0;
  const beam = cone?.map((v) => Math.cos(rad(v)));
  const round = sides !== 4;
  return {
    name: l.name,
    position,
    ...basis,
    kind: cone ? 1 : 0,
    cone: beam,
    gobo,
    goboScale,
    focus,
    spread: cone ? 2 * cone[0] + 4 : 155,
    size: [width / 2, height / 2],
    round,
    glow: intensity.clone().divideScalar(width * height * (round ? PI / 4 : 1)),
    sample(i, u, v) {
      let x = 2 * u - 1,
        y = 2 * v - 1;
      if (round) {
        const a = v * tau;
        const r =
          Math.sqrt(u) *
          (sides === 8 ? Math.cos(PI / 8) / Math.cos(a - (Math.round((a * 4) / PI) * PI) / 4) : 1);
        x = r * Math.cos(a);
        y = r * Math.sin(a);
      }
      return {
        position: position
          .clone()
          .addScaledVector(right, (x * width) / 2)
          .addScaledVector(up, (y * height) / 2),
        intensity,
      };
    },
    flux(p, from = position) {
      const dir = p.clone().sub(from),
        d2 = dir.lengthSq();
      dir.normalize();
      const angle = dir.dot(forward);
      let k = cone ? smoothstep(angle, ...beam) : angle * smoothstep(angle, 0.2, 0.32);
      if (gobo && k > 0) {
        const offset = from.clone().sub(position).divideScalar(focus);
        const uv = dir.divideScalar(angle).add(offset).multiplyScalar(goboScale);
        k *= cookie(gobo, uv.dot(right), uv.dot(up));
      }
      return intensity.clone().multiplyScalar(k / Math.max(0.1, d2));
    },
  };
}
// Sample both leaves of a hinged flat independently. Panel coordinates are
// also used for testing visibility between a source and a bounce point.
function surfaces(s) {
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
    if (!o.enabled || o.type === "light") continue;
    const { forward: n, right: r, up } = axes(o);
    if (o.type === "flat") {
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
  plane(V(0, 4.65, 0), V(0, 0, 1), V(1, 0, 0), s.paper.width, 9.3, s.paper.color);
  plane(V(0, 0, s.paper.length / 2), Y, V(1, 0, 0), s.paper.width, s.paper.length, s.paper.color);
  return out;
}
function blocked(planes, from, to, ignore) {
  // This runs thousands of times per edit. Plain numbers avoid the garbage.
  const dx = to.x - from.x,
    dy = to.y - from.y,
    dz = to.z - from.z;
  for (const b of planes) {
    if (b === ignore) continue;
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
    if (b.disc ? x * x + y * y <= 1 : Math.max(Math.abs(x), Math.abs(y)) <= 1) return true;
  }
  return false;
}
function reflected(lights, planes, target) {
  const points = [];
  const neck = target.clone().addScaledVector(Y, -0.6);
  let weight = 0;
  for (const b of planes) {
    const N = 60,
      shiny = b.finish === "gold" || b.finish === "silver";
    const area = (b.w * b.h * (b.disc ? PI / 4 : 1)) / N;
    for (let i = 0; i < N; i++) {
      const a = i * 2.39996,
        d = 0.5 * Math.sqrt((i + 0.5) / N);
      const x = b.disc ? Math.cos(a) * d : (i + 0.5) / N - 0.5;
      const y = b.disc ? Math.sin(a) * d : ((i * 0.618034 + 0.32) % 1) - 0.5;
      const pos = b.center
        .clone()
        .addScaledVector(b.r, x * b.w)
        .addScaledVector(b.u, y * b.h);
      for (const light of lights) {
        const from = light.sample(i, (i * 0.5251 + 0.3) % 1, (i * 0.7548 + 0.4) % 1).position;
        const incident = pos.clone().sub(from).normalize();
        const k = -incident.dot(b.n);
        if ((k <= 0 && !b.back) || blocked(planes, from, pos, b)) continue;
        const normal = k < 0 ? b.n.clone().negate() : b.n;
        const power = light
          .flux(pos, from)
          .multiply(k < 0 ? b.back : b.color)
          .multiplyScalar((Math.abs(k) * area) / PI);
        if (power.lengthSq() < 1e-10) continue;
        const p = pos.clone().addScaledVector(normal, 0.085);
        const n = shiny ? incident.reflect(normal) : normal;
        const r = (Math.abs(n.y) > 0.9 ? V(1, 0, 0) : Y.clone()).cross(n).normalize();
        // A silver or gold panel sends much of its energy into a narrow lobe.
        // Sample the rays reaching the portrait more often, compensating below.
        let score = power.length() / (4 + p.distanceToSquared(target));
        if (shiny) {
          const lobeAt = (pt) => Math.max(0, pt.clone().sub(p).normalize().dot(n)) ** 18;
          score *= 0.4 + 4.75 * (lobeAt(target) + lobeAt(neck));
        }
        weight += score;
        points.push({ p, n, r, u: n.clone().cross(r), power, lobe: shiny ? 18 : 1, score, limit: weight });
      }
    }
  }
  // Importance sampling keeps large, dim backdrops from starving small reflectors.
  if (!points.length) return [];
  return Array.from({ length: PASSES * 2 }, (_, i) => {
    const sample = ((i * 0.61803398875 + 0.39) % 1) * weight;
    let lo = 0,
      hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].limit >= sample) hi = mid;
      else lo = mid + 1;
    }
    const b = points[lo];
    return { ...b, power: b.power.clone().multiplyScalar(weight / b.score) };
  });
}
export function illuminate(s) {
  const sources = s.gear
    .filter((l) => l.type === "light" && l.enabled)
    .map((l) => source(l, s))
    .filter((l) => l.glow.lengthSq() > 0);
  const panels = surfaces(s),
    target = face(s),
    bounces = reflected(sources, panels, target);
  const ambient = V();
  for (const l of sources)
    ambient.add(
      l.glow
        .clone()
        .multiplyScalar(l.size[0] * l.size[1] * (l.round ? PI : 4) * (l.cone ? 0.00036 : 0.00125)),
    );
  return {
    sources,
    bounces,
    ambient,
    exposure: exposure(s.camera),
    readings: () => meter(sources, panels, target),
  };
}
const luma = V(0.2126, 0.7152, 0.0722);
// Incident reading at the face with the receptor turned toward the camera.
function incident(s) {
  const { sources, readings } = illuminate(s),
    target = face(s),
    view = at(s.camera).sub(target).normalize();
  return readings().reduce((sum, { signal }, i) => {
    const facing = sources[i].position.clone().sub(target).normalize().dot(view);
    return sum + signal * Math.max(0, 0.35 + 0.65 * facing);
  }, 0);
}
let reference;
export function meteredEV(s) {
  const light = incident(s) * exposure({ ...s.camera, ev: 0 });
  if (!(light > 0)) return null;
  const standard = setup();
  reference ??= incident(standard) * exposure(standard.camera);
  return clamp(Math.round(10 * Math.log2(reference / light)) / 10, -5, 5);
}

// Flat incident receptor turned toward each source. Readings isolate direct
// contributions, including panel occlusion, before the camera tone curve.
function meter(lights, panels, target) {
  return lights.map((light) => {
    const normal = target.clone().sub(light.position).normalize();
    const sum = V(),
      N = 96;
    for (let i = 0; i < N; i++) {
      const p = light.sample(i, (i + 0.5) / N, (i * 0.618034 + 0.27) % 1).position;
      if (blocked(panels, p, target)) continue;
      const cos = target.clone().sub(p).normalize().dot(normal);
      sum.addScaledVector(light.flux(target, p), Math.max(0, cos) / N);
    }
    return { name: light.name, signal: sum.dot(luma) };
  });
}
