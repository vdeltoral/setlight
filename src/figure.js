import * as THREE from "three";
import packed from "../assets/figure.bin";
const V = (...args) => new THREE.Vector3(...args);

export const POSES = {};
async function unpack() {
  // The site build serves the mesh as a file. The offline build embeds it.
  const source =
    typeof packed === "string"
      ? (await fetch(new URL(packed, document.baseURI))).body
      : new Blob([packed]).stream();
  return new Response(source.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
let ready;
export const loadFigure = () => (ready ??= unpack().then(read));

function read(buf) {
  const n = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))),
    total = head.triangles.reduce((a, b) => a + b) * 3;
  let at = 4 + n;
  const bytes = new Uint8Array(buf);
  const index = new Uint32Array(total),
    coarse = new Uint32Array(head.coarse * 3);
  let next = 0;
  for (const list of [index, coarse])
    for (let i = 0; i < list.length; i++) {
      let d = 0,
        shift = 0,
        b;
      do {
        b = bytes[at++];
        d |= (b & 127) << shift;
        shift += 7;
      } while (b > 127);
      list[i] = next - d;
      if (!d) next++;
    }
  const attribute = (list) => new THREE.BufferAttribute(list, 1);
  let from = 0;
  const partIndex = head.triangles.map((t) => attribute(index.slice(from, (from += t * 3)))),
    wholeIndex = attribute(index),
    lowIndex = attribute(coarse);
  // Vertices are packed in order of first use, with skin first.
  const skinCount = 1 + partIndex[0].array.reduce((a, b) => Math.max(a, b));
  const quantized = [];
  for (const p of head.poses) {
    const q = new Uint16Array(head.vertices * 3),
      base = p.name === "chin" ? quantized[0] : null;
    for (let axis = 0; axis < 3; axis++) {
      let last = 0;
      for (let i = 0; i < head.vertices; i++) {
        const z = bytes[at + i] | (bytes[at + head.vertices + i] << 8);
        last += (z >>> 1) ^ -(z & 1);
        q[i * 3 + axis] = base ? last + base[i * 3 + axis] : last;
      }
      at += head.vertices * 2;
    }
    quantized.push(q);
    // Most sessions use one or two poses, so build each on first use.
    let built;
    Object.defineProperty(POSES, p.name, {
      enumerable: true,
      configurable: true,
      get: () => (built ??= pose(p, q)),
    });
  }
  function pose(p, q) {
    const pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) pos[i] = head.lo + (q[i] / 65535) * (head.hi - head.lo);
    const position = new THREE.BufferAttribute(pos, 3);
    const geometry = (index, normal) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", position);
      if (normal) g.setAttribute("normal", normal);
      g.setIndex(index);
      return g;
    };
    const eyes = p.eyes.map((e) => V(...e)),
      fwd = V(...p.forward),
      up = V(...p.up),
      mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
    shapeLids(position, skinCount, mid, fwd, up);
    const whole = geometry(wholeIndex);
    whole.computeVertexNormals();
    whole.computeBoundingBox();
    return {
      parts: partIndex.map((index) => geometry(index, whole.getAttribute("normal"))),
      whole,
      low: geometry(lowIndex),
      eyes,
      mid,
      forward: fwd,
      up,
      face: V(...p.nose),
      head: mid.clone().addScaledVector(fwd, -0.22),
      seat: p.seat && V(...p.seat),
      bounds: whole.boundingBox,
    };
  }
}

// Round the lower lid into the cheek and recess the fold beneath it. Work
// in head space before computing normals so the fold also casts a shadow.
function shapeLids(position, skinCount, mid, forward, up) {
  const right = V().crossVectors(up, forward);
  const v = V();
  for (let i = 0; i < skinCount; i++) {
    v.fromBufferAttribute(position, i).sub(mid);
    const y = v.dot(up);
    if (y > -0.009 || y < -0.085 || v.dot(forward) < 0) continue;
    const x = (Math.abs(v.dot(right)) - 0.09925) / 0.056;
    if (Math.abs(x) >= 1) continue;
    const arc = y + 0.031 - 0.014 * x * x - 0.004 * x;
    const lid = Math.exp(-((arc / 0.009) ** 2));
    const fold = Math.exp(-(((arc + 0.018) / 0.013) ** 2));
    const depth =
      (0.0043 * lid - 0.0008 * fold) * (1 - x * x) ** 2 * THREE.MathUtils.smoothstep(-y, 0.009, 0.019);
    v.add(mid).addScaledVector(forward, depth);
    position.setXYZ(i, v.x, v.y, v.z);
  }
}

// The cheek and the side of the nose that return light into each socket.
// Locate them once in the rest shape. The same vertices follow every pose
// and face shape, even when a tight crop leaves them out of the photograph.
let landmarks;
export function eyePatches(skin) {
  if (!landmarks) {
    const rest = POSES.stand,
      v = V();
    const indices = new Set(rest.parts[0].index.array);
    landmarks = [1, -1].flatMap((side) =>
      [V(0.094, -0.073, 0.055), V(0.028, -0.064, 0.1)].map((offset) => {
        offset.x *= side;
        const target = offset.add(rest.mid);
        let best,
          least = Infinity;
        for (const i of indices) {
          const d = v.fromBufferAttribute(rest.whole.attributes.position, i).distanceToSquared(target);
          if (d < least) {
            best = i;
            least = d;
          }
        }
        return best;
      }),
    );
  }
  return landmarks.map((i) => ({
    p: V().fromBufferAttribute(skin.attributes.position, i),
    n: V().fromBufferAttribute(skin.attributes.normal, i),
  }));
}

// Each pose shares the standing mesh's vertex order. Use that rest shape
// for garment seams and body proportions even when the knees are bent.
let bun;
function bunVertices() {
  const geo = POSES.stand.parts[2],
    idx = geo.index.array,
    p = geo.attributes.position;
  const graph = new Map();
  let rear = idx[0];
  for (let i = 0; i < idx.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = idx[i + j];
      if (p.getZ(a) < p.getZ(rear)) rear = a;
      if (!graph.has(a)) graph.set(a, []);
      graph.get(a).push(idx[i + ((j + 1) % 3)], idx[i + ((j + 2) % 3)]);
    }
  }
  const indices = new Set([rear]);
  for (const i of indices) for (const j of graph.get(i)) indices.add(j);
  return indices;
}
export function figure(model) {
  const base = POSES[model.pose];
  if (
    model.face === "oval" &&
    model.build === "regular" &&
    model.hairstyle === "bun" &&
    model.outfit === "sleeveless"
  )
    return base;
  const rest = POSES.stand.whole.attributes.position;
  const pos = base.whole.attributes.position.clone();
  const smooth = (v, a, b) => THREE.MathUtils.smoothstep(v, a, b);
  const [shoulders, waist, hips, depth] = {
    regular: [0, 0, 0, 0],
    lean: [-0.08, -0.13, -0.09, -0.1],
    athletic: [0.19, 0.02, 0.03, 0.13],
    full: [0.12, 0.34, 0.3, 0.29],
  }[model.build];
  const [jaw, cheek, brow, chin, nose] = {
    oval: [0, 0, 0, 0, 0],
    square: [0.132, 0.05, 0.055, 0.002, 0.16],
    round: [0.092, 0.088, 0.035, -0.019, 0.06],
    heart: [-0.087, 0.05, 0.064, 0.006, -0.13],
  }[model.face];
  const v = V();
  for (let i = 0; i < pos.count; i++) {
    const y = rest.getY(i);
    v.fromBufferAttribute(pos, i);
    if (y < 4.86) {
      const weight = smooth(y, 0.42, 2.7) * (1 - smooth(y, 4.47, 4.86));
      const width = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(hips, waist, smooth(y, 2.9, 3.5)),
        shoulders,
        smooth(y, 3.55, 4.36),
      );
      v.x *= 1 + weight * width;
      v.z += (rest.getZ(i) + 0.045) * depth * weight;
    } else {
      const x = Math.abs(rest.getX(i)),
        h = y - 5.19755;
      const mask = smooth(y, 4.86, 4.99) * (1 - smooth(y, 5.32, 5.56));
      const width = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(jaw, cheek, smooth(h, -0.22, -0.08)),
        brow,
        smooth(h, -0.08, 0.11),
      );
      const awayFromEye = Math.max(smooth(x, 0.138, 0.215), smooth(Math.abs(h), 0.055, 0.135));
      v.x *=
        1 +
        mask * (width * awayFromEye + nose * (1 - smooth(x, 0.035, 0.08)) * smooth(rest.getZ(i), 0.19, 0.24));
      v.addScaledVector(base.up, -chin * mask * (1 - smooth(h, -0.27, -0.075)));
      v.addScaledVector(
        base.forward,
        mask *
          cheek *
          0.2 *
          smooth(x, 0.09, 0.18) *
          smooth(rest.getZ(i), 0.04, 0.14) *
          (1 - smooth(Math.abs(h + 0.115), 0.02, 0.11)),
      );
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const noBun = model.hairstyle !== "bun";
  if (noBun) bun ??= bunVertices();
  const geometry = (geo, filter = false) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", pos);
    g.setIndex(
      noBun && filter
        ? new THREE.BufferAttribute(
            geo.index.array.filter((i) => !bun.has(i)),
            1,
          )
        : geo.index,
    );
    return g;
  };
  const whole = geometry(base.whole, true);
  whole.computeVertexNormals();
  const parts = base.parts.map((geo, i) => {
    const g = geometry(geo, i === 2);
    g.setAttribute("normal", whole.attributes.normal);
    if (i === 0) g.setAttribute("rest", rest);
    return g;
  });
  return { ...base, parts, whole, low: geometry(base.low, true), custom: true };
}

// The parts of the skin mesh that a shirt covers, in rest coordinates.
export const garments = { crew: { neck: 4.56, sleeve: 4.09 }, roll: { neck: 4.86, sleeve: 2.94 } };
const covered = ({ neck, sleeve }, x, y, z) => {
  const collar =
    neck > 4.8
      ? neck
      : neck + Math.min(0.17, 1.2 * x * x) + 0.095 * (1 - THREE.MathUtils.smoothstep(z, -0.2, 0.1));
  return y < collar && y > sleeve;
};
// The skin carries on a little way under the edge of the suit. No light gets
// there, so find the points with fabric within three quarters of an inch.
const FABRIC = 0.062;
function hidden(points, { index }, position) {
  const p = position.array,
    { array } = index;
  const under = points.filter((q) => q.part !== "suit"),
    side = V(),
    a = V(),
    b = V(),
    c = V(),
    out = V();
  for (let t = 0; t < array.length; t += 3) {
    const i = 3 * array[t],
      x = p[i],
      y = p[i + 1],
      z = p[i + 2];
    for (const q of under) {
      if (q.hidden || Math.abs(x - q.p.x) > 0.2 || Math.abs(y - q.p.y) > 0.2 || Math.abs(z - q.p.z) > 0.2)
        continue;
      // Möller-Trumbore, from the point straight out.
      a.set(x, y, z);
      b.fromArray(p, 3 * array[t + 1]).sub(a);
      c.fromArray(p, 3 * array[t + 2]).sub(a);
      side.crossVectors(q.n, c);
      const det = b.dot(side);
      if (Math.abs(det) < 1e-12) continue;
      out.copy(q.p).sub(a);
      const u = out.dot(side) / det;
      if (u < 0 || u > 1) continue;
      out.cross(b);
      const v = q.n.dot(out) / det,
        far = c.dot(out) / det;
      if (v >= 0 && u + v <= 1 && far > 0 && far < FABRIC) q.hidden = true;
    }
  }
}
// Spread points over the surface by area for the light it reflects. The
// result only changes with the model's appearance, not its position.
let cache = {};
export function patches(model, bands, each) {
  const { pose, face, build, hairstyle, outfit } = model;
  const count = bands * each;
  const key = [pose, face, build, hairstyle, outfit, bands, each].join();
  if (cache.key === key) return cache;
  const { parts } = figure(model),
    rest = POSES.stand.whole.attributes.position,
    shirt = garments[outfit];
  const pos = parts[0].attributes.position,
    corner = [V(), V(), V()],
    side = V();
  const read = (index, t) => corner.map((v, k) => v.fromBufferAttribute(pos, index.getX(t + k)));
  const areas = [];
  let total = 0;
  for (const { index } of parts.slice(0, 3))
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = read(index, t);
      total += b.sub(a).cross(side.copy(c).sub(a)).length() / 2;
      areas.push({ index, t, limit: total });
    }
  const points = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    while (at < areas.length - 1 && areas[at].limit < ((i + 0.5) / count) * total) at++;
    const { index, t } = areas[at],
      [a, b, c] = read(index, t);
    const p = a.clone().add(b).add(c).divideScalar(3),
      n = b.clone().sub(a).cross(side.copy(c).sub(a)).normalize();
    let part = ["skin", "suit", "hair"][parts.findIndex((g) => g.index === index)];
    const v = index.getX(t);
    if (part === "skin" && shirt && covered(shirt, rest.getX(v), rest.getY(v), rest.getZ(v))) part = "suit";
    points.push({ p, n, part, hidden: false });
  }
  hidden(points, parts[1], pos);
  // Sort into bands by height and shuffle each band. Every pass then draws
  // one point from the legs, one from the chest and so on.
  points.sort((a, b) => a.p.y - b.p.y);
  const mixed = points.map((_, i) => {
    const band = Math.floor(i / each);
    return points[band * each + (((i % each) * 53 + band * 29) % each)];
  });
  return (cache = { key, points: mixed, area: total / count });
}

// The additional hair volume follows the same local axes as the eyes.
export function hairVolume(p, style) {
  const verts = [],
    indices = [],
    point = V(),
    right = p.eyes[0].clone().sub(p.eyes[1]).normalize();
  function lock(x, y, z, w, h, d, tilt, seed) {
    const start = verts.length / 3,
      cols = style === "bob" ? 24 : 10,
      rows = cols;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const a = (i / cols) * Math.PI * 2,
          b = (j / rows) * Math.PI,
          t = Math.cos(b);
        const ripple = 1 + 0.018 * Math.sin(5 * a + seed + 3 * t) + 0.016 * Math.sin(8 * a - 4 * t);
        const r = Math.sin(b) ** (style === "bob" ? 0.68 : 0.9) * ripple;
        point
          .copy(p.mid)
          .addScaledVector(right, x + w * r * Math.cos(a) + tilt * t)
          .addScaledVector(p.up, y + h * t)
          .addScaledVector(p.forward, z + d * r * Math.sin(a));
        verts.push(...point.toArray());
        if (i && j) {
          const k = start + j * (cols + 1) + i;
          indices.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1);
        }
      }
  }
  if (style === "bob") {
    // A curved part at the crown, falling to a blunt cut at the jaw.
    const steps = 128,
      rows = 32;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= steps; i++) {
        const t = j / rows,
          u = i / steps,
          side = u * 2 - 1;
        const a =
          side * (2.32 + 0.73 * (1 - THREE.MathUtils.smoothstep(t, 0, 0.43)) + 0.05 * Math.sin(t * 6));
        const drape = Math.sin((Math.min(1, Math.sqrt(t) * 1.65) * Math.PI) / 2);
        const edge = 0.008 * Math.cos(26 * a + 3 * t) + 0.004 * Math.cos(46 * a - 5 * t);
        const r = drape * (1 + edge - 0.055 * Math.sin(t * 6.28) - 0.044 * t ** 14);
        const x = 0.339 * Math.sin(a) * r + 0.034 * (1 - t) ** 3;
        const y = 0.425 - t * (0.992 - 0.096 * side ** 2 + edge) + 0.009 * Math.sin(14 * a) * t;
        const z = -0.178 - 0.414 * Math.cos(a) * r - 0.043 * t;
        point.copy(p.mid).addScaledVector(right, x).addScaledVector(p.up, y).addScaledVector(p.forward, z);
        verts.push(...point.toArray());
        if (i && j) {
          const k = j * (steps + 1) + i;
          indices.push(k - steps - 2, k - steps - 1, k, k - steps - 2, k, k - 1);
        }
      }
    lock(0, 0.206, -0.196, 0.297, 0.205, 0.362, 0, 4);
  } else {
    // A deterministic spiral distributes curls over the scalp.
    for (let i = 0; i < 520; i++) {
      const t = 1 - (1.66 * i) / 520,
        r = Math.sqrt(1 - t * t),
        a = i * 2.39996;
      const x = 0.325 * r * Math.cos(a),
        z = 0.377 * r * Math.sin(a);
      if (z > 0.04 && t < 0.36 + z * 0.65) continue;
      if (z > -0.075 && t < -0.19) continue;
      const size = 0.036 + 0.042 * Math.sin(i * 2.741) ** 2;
      lock(x, 0.065 + 0.36 * t, z - 0.206, size, size * 1.12, size, 0, i);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
