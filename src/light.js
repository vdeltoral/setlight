import { Color } from "three";
import {
  axes,
  temperature,
  at,
  clamp,
  dimensions,
  exposure,
  face,
  modelScale,
  rotate,
  meterAperture,
  V,
  Y,
  rad,
} from "./setup.js";
import { walls, back } from "./spaces.js";
import { weather } from "./weather.js";
import { finishes } from "./studio.js";
import { patches } from "./figure.js";
import {
  PASSES,
  LIFT,
  SKIN_LIFT,
  source,
  daylight,
  sunlight,
  sampleSource,
  directSignal,
} from "./emitters.js";
const PI = Math.PI;
const luma = V(0.2126, 0.7152, 0.0722);
const tint = (hex) => {
  const c = new Color(hex);
  return V(c.r, c.g, c.b);
};
// Every surface also returns a little light from its top layer, whatever its
// colour. It is most of what a black flat, black paper or a dark floor gives
// back. These are the averages of the reflectance in the photograph.
const sheens = { panel: [0.957, 0.03], paper: [0.984, 0.008], skin: [0.966, 0.04], suit: [0.97, 0.022] };
const reflects = (hex, [through, sheen]) => tint(hex).multiplyScalar(through).addScalar(sheen);
// Metallised fabric returns more light than its photographed colour suggests.
const metals = { silver: V(0.8, 0.81, 0.82), gold: V(0.86, 0.56, 0.2) };
// Sample both leaves of a hinged flat independently. Panel coordinates are
// also used for testing visibility between a source and a bounce point.
function surfaces(s, panels) {
  const out = [];
  function plane(center, n, r, w, h, color, finish = "white", disc = false, back, sheen = sheens.panel) {
    out.push({
      center,
      n,
      r,
      u: n.clone().cross(r),
      w,
      h,
      color: metals[finish] || reflects(color, sheen),
      finish,
      disc,
      back: back && reflects(back, sheen),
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
  const p = s.paper;
  if (p.visible) {
    const { right, forward } = axes(p);
    plane(at(p).setY(p.y / 2), forward, right, p.width, p.y, p.color, "white", false, p.color, sheens.paper);
    plane(
      at(p)
        .setY(0)
        .addScaledVector(forward, p.length / 2),
      Y,
      right,
      p.width,
      p.length,
      p.color,
      "white",
      false,
      undefined,
      sheens.paper,
    );
  }
  for (const wall of panels) {
    plane(wall.center, wall.forward, wall.right, wall.width, wall.height, wall.color);
    Object.assign(out.at(-1), { holes: wall.holes, shell: true });
  }
  if (s.room) {
    const { width, length, height } = s.room;
    plane(V(0, height, back + length / 2), V(0, -1, 0), V(1, 0, 0), width, length, 0xd5d5d5);
    plane(V(0, -0.012, back + length / 2), Y, V(1, 0, 0), width, length, 0x666770);
    for (const b of out.slice(-2)) b.shell = true;
  } else {
    // The open set still has a grey floor beyond the edges of the sweep.
    plane(at(s.model).setY(-0.012), Y, V(1, 0, 0), 26, 26, 0x666770);
  }
  return out;
}
// Where the line crosses a panel, as a fraction of the way along it. This
// runs thousands of times per edit. Plain numbers avoid the garbage.
function crossing(b, from, dx, dy, dz) {
  const { center, n, r, u } = b;
  let ex = from.x - center.x,
    ey = from.y - center.y,
    ez = from.z - center.z;
  const t = -(ex * n.x + ey * n.y + ez * n.z) / (dx * n.x + dy * n.y + dz * n.z);
  if (!(t > 0.001 && t < Infinity)) return Infinity;
  ex += dx * t;
  ey += dy * t;
  ez += dz * t;
  const x = (2 * (ex * r.x + ey * r.y + ez * r.z)) / b.w,
    y = (2 * (ex * u.x + ey * u.y + ez * u.z)) / b.h;
  if (Math.max(Math.abs(x), Math.abs(y)) > 1) return Infinity;
  if (b.disc && x * x + y * y > 1) return Infinity;
  if (b.aperture > 4) {
    const step = (2 * PI) / b.aperture,
      a = Math.round(Math.atan2(y, x) / step) * step;
    if (x * Math.cos(a) + y * Math.sin(a) > Math.cos(step / 2)) return Infinity;
  }
  return t;
}
function blocked(planes, from, to, ignore) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    dz = to.z - from.z;
  for (const b of planes) if (b !== ignore && crossing(b, from, dx, dy, dz) < 0.999) return true;
  return false;
}
// The sun stands outside. Its light starts at the glass it comes through.
function shaded(planes, light, from, to, ignore) {
  const start = light.entry ? light.entry(to, from) : from;
  return !start || blocked(planes, start, to, ignore);
}
const glazed = (b, x, y) =>
  b.holes?.some(
    (h) => h.kind !== "door" && Math.abs(h.x - x) < h.width / 2 && Math.abs(h.y - y) < h.height / 2,
  );
// A fixed sequence for each path keeps the light steady while a panel moves.
function sequence(seed) {
  let a = Math.imul(seed + 1, 0x9e3779b1);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function basis(n) {
  const r = (Math.abs(n.y) > 0.9 ? V(1, 0, 0) : Y.clone()).cross(n).normalize();
  return { r, u: n.clone().cross(r) };
}
// The patches of the model stand for its surface as overlapping discs. They
// come in bands by height, and most paths miss the box around each band.
const FIELDS = 7;
function bands(parts) {
  const out = [];
  for (let from = 0; from < parts.length; from += PASSES) {
    const discs = [],
      low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (const { pos, n, area } of parts.slice(from, from + PASSES)) {
      const square = (1.6 * area) / PI,
        r = Math.sqrt(square);
      discs.push(pos.x, pos.y, pos.z, n.x, n.y, n.z, square);
      [pos.x, pos.y, pos.z].forEach((v, k) => {
        low[k] = Math.min(low[k], v - r);
        high[k] = Math.max(high[k], v + r);
      });
    }
    out.push({ from, low, high, discs: Float64Array.from(discs) });
  }
  return { parts, bands: out };
}
function meets(figure, from, dir, near) {
  const { x: ox, y: oy, z: oz } = from,
    { x: dx, y: dy, z: dz } = dir;
  let hit = -1;
  for (const { from: first, low, high, discs } of figure.bands) {
    const ax = (low[0] - ox) / dx,
      bx = (high[0] - ox) / dx,
      ay = (low[1] - oy) / dy,
      by = (high[1] - oy) / dy,
      az = (low[2] - oz) / dz,
      bz = (high[2] - oz) / dz;
    const enter = Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)),
      leave = Math.min(near, Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
    if (!(enter < leave)) continue;
    for (let i = 0; i < discs.length; i += FIELDS) {
      const nx = discs[i + 3],
        ny = discs[i + 4],
        nz = discs[i + 5],
        facing = dx * nx + dy * ny + dz * nz;
      if (facing >= 0) continue;
      const x = discs[i] - ox,
        y = discs[i + 1] - oy,
        z = discs[i + 2] - oz,
        t = (x * nx + y * ny + z * nz) / facing;
      if (!(t >= 0.001 && t < near)) continue;
      const ex = dx * t - x,
        ey = dy * t - y,
        ez = dz * t - z;
      if (ex * ex + ey * ey + ez * ez > discs[i + 6]) continue;
      near = t;
      hit = first + i / FIELDS;
    }
  }
  return hit < 0 ? null : figure.parts[hit];
}
// Few random paths would find the model, and a bounced key light reaches it no
// other way. Join the first surface to the points on the body in this pass.
function toModel({ p, n, normal, lobe }, power, planes, figure, pass) {
  const out = [];
  for (let k = pass; k < figure.parts.length; k += PASSES) {
    const part = figure.parts[k],
      dir = part.pos.clone().sub(p),
      d2 = dir.lengthSq();
    if (!part.area || dir.dot(normal) <= 0 || dir.dot(part.n) >= 0) continue;
    if (blocked(planes, p, part.pos)) continue;
    dir.divideScalar(Math.sqrt(d2));
    if (meets(figure, p, dir, Math.sqrt(d2) - 0.12)) continue;
    const e =
      (((Math.max(0, dir.dot(n)) ** lobe * (lobe + 1)) / 2) * -dir.dot(part.n)) / (d2 + part.area / PI);
    out.push({
      p: part.pos.clone().addScaledVector(part.n, SKIN_LIFT),
      n: part.n,
      normal: part.n,
      power: power
        .clone()
        .multiply(part.color)
        .multiplyScalar((e * part.area * PASSES) / PI),
      lobe: 1,
      body: true,
    });
  }
  return out;
}
// Follow light that has left one surface to the next, up to the point where
// even a white room has absorbed it. Each stop is a new source in the room.
const CHAINS = 3,
  DEPTH = 8,
  BODY = 3;
function chain(start, power, planes, figure, pass, random) {
  const out = toModel(start, power, planes, figure, pass);
  let { p, n, normal, lobe } = start;
  power = power.clone();
  for (let depth = 0; depth < DEPTH; depth++) {
    const c = random() ** (1 / (lobe + 1)),
      sin = Math.sqrt(1 - c * c),
      a = 2 * PI * random();
    const { r, u } = basis(n);
    const dir = u
      .multiplyScalar(sin * Math.sin(a))
      .addScaledVector(r, sin * Math.cos(a))
      .addScaledVector(n, c);
    if (dir.dot(normal) <= 0) break;
    let near = Infinity,
      hit;
    for (const b of planes) {
      const t = crossing(b, p, dir.x, dir.y, dir.z);
      if (t < near) [near, hit] = [t, b];
    }
    const part = meets(figure, p, dir, near);
    if (part) {
      power.multiply(part.color);
      n = normal = part.n;
      lobe = 1;
      p = part.pos.clone().addScaledVector(normal, SKIN_LIFT);
      // The first leg to the model is in the list from the start.
      if (depth) out.push({ p, n, normal, power: power.clone(), lobe, body: true });
      continue;
    }
    if (!hit) break;
    const pos = p.clone().addScaledVector(dir, near),
      local = pos.clone().sub(hit.center);
    if (glazed(hit, local.dot(hit.r), local.dot(hit.u))) break;
    const behind = dir.dot(hit.n) > 0;
    if (behind && !hit.back) break;
    // All the flux of the path lands here. A matte surface sends it on with
    // the same peak intensity, less what the surface absorbs.
    power.multiply(behind ? hit.back : hit.color);
    if (power.dot(luma) <= 0) break;
    normal = behind ? hit.n.clone().negate() : hit.n;
    n = normal;
    lobe = 1;
    p = pos.addScaledVector(normal, LIFT);
    out.push({ p, n, normal, power: power.clone(), lobe });
  }
  return out;
}
// A patch of sun covers little of a wall or floor. Follow the beam in from the
// windows to find it, so that its reflection does not depend on a few hits.
function sunbeams(light, planes, index, target, found) {
  const count = 4 * PASSES,
    dir = light.forward,
    flux = light.beam / count;
  for (let sample = 0; sample < count; sample++) {
    const i = sample % PASSES,
      j = ((i * 53 + 17) % PASSES) + sample - i;
    const from = light.enter((j + 0.5) / count, (j * 0.618034 + 0.32) % 1);
    let near = Infinity,
      hit;
    for (const b of planes) {
      const t = crossing(b, from, dir.x, dir.y, dir.z);
      if (t < near) [near, hit] = [t, b];
    }
    if (!hit?.shell) continue;
    const pos = from.addScaledVector(dir, near),
      local = pos.clone().sub(hit.center);
    if (glazed(hit, local.dot(hit.r), local.dot(hit.u))) continue;
    const n = hit.n,
      power = light.intensity
        .clone()
        .multiply(hit.color)
        .multiplyScalar(flux / PI),
      p = pos.addScaledVector(n, LIFT),
      strength = power.length();
    found(i, {
      p,
      n,
      normal: n,
      power,
      lobe: 1,
      area: flux / Math.max(0.05, -dir.dot(n)),
      strength,
      score: strength / (4 + p.distanceToSquared(target)),
      index,
    });
  }
}
// Choose paths in proportion to their score. The weight keeps the sum true.
function choose(points, offset, count = 1, key = "score") {
  let total = 0;
  for (const p of points) total += p[key];
  if (!(total > 0)) return [];
  return Array.from({ length: count }, (_, k) => {
    let sample = ((k + offset) / count) * total;
    const b = points.find((p) => (sample -= p[key]) <= 0) || points.at(-1);
    return { ...b, ...basis(b.n), scale: total / (b[key] * count) };
  });
}
function reflected(lights, planes, body, target) {
  if (!lights.length) return [];
  const bins = Array.from({ length: PASSES }, () => []),
    onBody = Array.from({ length: PASSES }, () => []),
    skin = [];
  const paths = [];
  const origins = lights.map((s) => {
    s.bounces = Array.from({ length: PASSES }, () => []);
    return Array.from({ length: PASSES }, (_, i) => sampleSource(s, i));
  });
  const figure = bands(body);
  // The share of the set that each of the later stops stands for.
  const share = planes.reduce((sum, b) => sum + (b.aperture ? 0 : b.w * b.h), 0) / PASSES;
  const neck = target.clone().addScaledVector(Y, -0.6);
  // Light off the body matters most on the jaw and neck, close to the shirt.
  const reach = (p) => Math.min(p.distanceToSquared(target), p.distanceToSquared(neck));
  for (const b of planes) {
    if (b.aperture) continue;
    const shiny = b.finish in metals;
    // A metallic reflector can direct most of its light at the face from
    // a small part of its surface. Sample one point per annulus per pass.
    // A lamp may stand close to a V-flat and light it very unevenly.
    const count = shiny ? 8 * PASSES : b.back && b.w < 4 ? 4 * PASSES : PASSES;
    const area = (b.w * b.h * (b.disc ? PI / 4 : 1)) / count;
    for (let sample = 0; sample < count; sample++) {
      const i = sample % PASSES;
      const j = ((i * 53 + 17) % PASSES) + sample - i;
      const a = j * 2.39996,
        d = 0.5 * Math.sqrt((j + 0.5) / count);
      const x = b.disc ? Math.cos(a) * d : (j + 0.5) / count - 0.5;
      const y = b.disc ? Math.sin(a) * d : ((j * 0.618034 + 0.32) % 1) - 0.5;
      if (glazed(b, x * b.w, y * b.h)) continue;
      const pos = b.center
        .clone()
        .addScaledVector(b.r, x * b.w)
        .addScaledVector(b.u, y * b.h);
      for (const [index, light] of lights.entries()) {
        if (light.beam && b.shell) continue;
        const { position: from, weight } = origins[index][i];
        const incident = pos.clone().sub(from).normalize();
        const k = -incident.dot(b.n);
        if ((k <= 0 && !b.back) || shaded(planes, light, from, pos, b)) continue;
        const normal = k < 0 ? b.n.clone().negate() : b.n;
        const power = light
          .flux(pos, from, weight)
          .multiply(k < 0 ? b.back : b.color)
          .multiplyScalar((Math.abs(k) * area) / PI);
        if (power.lengthSq() <= 0) continue;
        const p = pos.clone().addScaledVector(normal, LIFT);
        const n = shiny ? incident.reflect(normal) : normal;
        // A silver or gold panel sends much of its energy into a narrow lobe.
        // Sample the rays reaching the portrait more often, compensating below.
        const strength = power.length();
        let score = strength / (4 + p.distanceToSquared(target));
        if (shiny) {
          const lobeAt = (pt) => Math.max(0, pt.clone().sub(p).normalize().dot(n)) ** 18;
          score *= 0.4 + 4.75 * (lobeAt(target) + lobeAt(neck));
        }
        const path = {
          p,
          n,
          normal,
          power,
          lobe: shiny ? 18 : 1,
          area,
          strength,
          score,
          index,
        };
        bins[i].push(path);
        paths.push(path);
      }
    }
  }
  for (const [index, light] of lights.entries())
    if (light.beam)
      sunbeams(light, planes, index, target, (i, path) => {
        bins[i].push(path);
        paths.push(path);
      });
  // Skin and clothing light each other: the chest fills the chin, and
  // an arm picks up the colour of the shirt beside it.
  for (const [sample, { pos, n, color, area }] of body.entries()) {
    const i = sample % PASSES;
    for (const [index, light] of lights.entries()) {
      const { position: from, weight } = origins[index][i];
      const k = from.clone().sub(pos).normalize().dot(n);
      if (k <= 0 || shaded(planes, light, from, pos)) continue;
      const power = light
        .flux(pos, from, weight)
        .multiply(color)
        .multiplyScalar((k * area) / PI);
      if (power.lengthSq() <= 0) continue;
      const p = pos.clone().addScaledVector(n, SKIN_LIFT);
      const strength = power.length(),
        score = strength / (1 + reach(p));
      const path = { p, n, normal: n, power, lobe: 1, area, body: true, strength, score, index };
      skin.push(path);
      onBody[i].push(path);
      paths.push(path);
    }
  }
  // Stratify by pass so moving a reflector never batches the brightest
  // paths in a single preview frame. An entirely dark pass contributes zero.
  // The body has few points in each pass, at very different distances from
  // the face. Share all of them out evenly instead, or the face would flicker.
  const spread = choose(skin, 0.5, BODY * PASSES);
  for (let i = 0; i < PASSES; i++) {
    const offset = (i * 0.41421356237 + 0.39) % 1;
    const later = [];
    for (const [k, first] of choose([...bins[i], ...onBody[i]], offset, CHAINS, "strength").entries())
      for (const stop of chain(
        first,
        first.power.clone().multiplyScalar(first.scale),
        planes,
        figure,
        i,
        sequence(i * CHAINS + k),
      ))
        later.push({
          ...stop,
          area: stop.body ? Math.min(share, 0.8) : share,
          gate: first.p,
          onBody: !!first.body,
          index: first.index,
          score:
            stop.power.length() / (stop.body ? 0.4 + reach(stop.p) : 4 + stop.p.distanceToSquared(target)),
        });
    paths.push(...later);
    for (const b of [
      ...choose(bins[i], offset, 2),
      ...(spread.length
        ? Array.from({ length: BODY }, (_, k) => spread[((i * 53 + 17 + 43 * k) % PASSES) * BODY + k])
        : []),
      ...choose(
        later.filter((b) => !b.body),
        (offset + 0.73) % 1,
      ),
      ...choose(
        later.filter((b) => b.body),
        (offset + 0.19) % 1,
      ),
    ])
      // Reuse the exact source shadow map for the first leg of this path.
      lights[b.index].bounces[i].push({
        ...b,
        gate: b.gate || b.p,
        onBody: b.gate ? b.onBody : !!b.body,
        power: b.power.clone().multiplyScalar(PASSES * b.scale),
        // One path speaks for the others that were passed over. Spread its
        // light over all of their surface, or it burns a spot into a corner.
        // Closer than two inches, one bright patch would show as a speck.
        area: b.gate ? b.area : clamp(b.area * b.scale, b.body ? 0.08 : b.area, Math.max(share, b.area)),
      });
  }
  // A single meter position can afford the entire quadrature.
  return paths;
}
// Points spread evenly over the model, in the pose and place of the setup.
function body(s) {
  const m = s.model,
    scale = modelScale(m),
    q = rotate(m),
    origin = at(m);
  const colors = {
    skin: reflects(m.skin, sheens.skin),
    suit: reflects(m.suit, sheens.suit),
    hair: reflects(m.hair, sheens.panel),
  };
  const { points, area } = patches(m, 8, PASSES);
  return points.map(({ p, n, part, hidden }) => ({
    pos: p.clone().multiplyScalar(scale).applyQuaternion(q).add(origin),
    n: n.clone().applyQuaternion(q),
    color: colors[part],
    area: hidden ? 0 : area * scale * scale,
  }));
}
export function illuminate(s) {
  const sources = s.gear
    .filter((l) => l.type === "light" && l.enabled)
    .map((l) => source(l, s))
    .filter((l) => l.glow.lengthSq() > 0);
  const room = walls(s.room);
  if (s.room?.daylight) {
    const sky = weather(s.room);
    for (const l of [...room.map((wall) => daylight(s, wall, sky)), sunlight(s, room, sky)])
      if (l) sources.push(l);
  }
  const { iso } = s.camera;
  const panels = surfaces(s, room),
    target = face(s),
    bounces = reflected(sources, panels, body(s), target);
  return {
    sources,
    bounces,
    balance: V(1, 1, 1).divide(temperature(s.camera.wb)),
    exposure: exposure(s.camera),
    readings: () =>
      sources.map((light) => {
        const signal = directSignal(light, target, (from, to) => shaded(panels, light, from, to));
        return { name: light.name, signal, aperture: meterAperture(signal, iso) };
      }),
    incident: () => incident(sources, bounces, panels, target, at(s.camera).sub(target).normalize()),
  };
}
// Auto exposure uses a camera-facing dome. Project each incoming ray
// separately, particularly for windows that extend behind the subject.
function incident(sources, bounces, planes, target, view) {
  const sum = V();
  const response = (dir) => clamp((1 - dir.dot(view)) / 2, 0, 1);
  for (const light of sources) {
    for (let i = 0; i < PASSES; i++) {
      const { position: p, weight } = sampleSource(light, i);
      if (shaded(planes, light, p, target)) continue;
      sum.addScaledVector(
        light.flux(target, p, weight),
        response(target.clone().sub(p).normalize()) / PASSES,
      );
    }
  }
  for (const b of bounces) {
    const dir = target.clone().sub(b.p);
    const d2 = dir.lengthSq();
    // The meter stands in for the head, so the head itself adds nothing.
    if (b.body && d2 < 0.6) continue;
    dir.normalize();
    const k = (Math.max(0, dir.dot(b.n)) ** b.lobe * (b.lobe + 1)) / 2;
    if (k && dir.dot(b.normal) > 0 && !blocked(planes, b.p, target))
      sum.addScaledVector(b.power, (response(dir) * k) / (d2 + b.area / PI));
  }
  return sum.dot(luma);
}
export function meteredEV(s) {
  const light = illuminate(s).incident() * exposure({ ...s.camera, ev: 0 });
  if (!(light > 0)) return null;
  return clamp(Math.round(10 * Math.log2(PI / light)) / 10, -5, 5);
}
