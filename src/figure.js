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
    const whole = geometry(wholeIndex);
    whole.computeVertexNormals();
    whole.computeBoundingBox();
    const eyes = p.eyes.map((e) => V(...e)),
      fwd = V(...p.forward),
      mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
    return {
      parts: partIndex.map((index) => geometry(index, whole.getAttribute("normal"))),
      whole,
      low: geometry(lowIndex),
      eyes,
      forward: fwd,
      up: V(...p.up),
      face: V(...p.nose),
      head: mid.clone().addScaledVector(fwd, -0.22),
      seat: p.seat && V(...p.seat),
      bounds: whole.boundingBox,
    };
  }
}
