import * as THREE from "three";
import figureBytes from "../assets/figure.bin";
const V = (...args) => new THREE.Vector3(...args);
function readFigure() {
  const buf = figureBytes.buffer.slice(
      figureBytes.byteOffset,
      figureBytes.byteOffset + figureBytes.byteLength,
    ),
    n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))),
    total = head.triangles.reduce((a, b) => a + b) * 3;
  let at = 4 + n;
  const index = new Uint32Array(buf, at, total);
  at += total * 4;
  const coarse = new Uint32Array(buf, at, head.coarse * 3);
  at += head.coarse * 12;
  at += head.vertices * 2; // Reserved arm weights from the shared mesh format.
  const poses = {};
  for (const p of head.poses) {
    const q = new Uint16Array(buf, at, head.vertices * 3),
      pos = new Float32Array(q.length);
    at += q.byteLength;
    for (let i = 0; i < q.length; i++) pos[i] = head.lo + (q[i] / 65535) * (head.hi - head.lo);
    const position = new THREE.BufferAttribute(pos, 3),
      parts = [];
    let from = 0;
    const whole = new THREE.BufferGeometry();
    whole.setAttribute("position", position);
    whole.setIndex(new THREE.BufferAttribute(index, 1));
    whole.computeVertexNormals();
    const normal = whole.getAttribute("normal");
    for (const t of head.triangles) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", position);
      g.setAttribute("normal", normal);
      g.setIndex(new THREE.BufferAttribute(index.slice(from, from + t * 3), 1));
      from += t * 3;
      parts.push(g);
    }
    const low = new THREE.BufferGeometry();
    low.setAttribute("position", position);
    low.setIndex(new THREE.BufferAttribute(coarse, 1));
    if (p.name === "lie") continue;
    const eyes = p.eyes.map((e) => V(...e)),
      fwd = V(...p.forward),
      mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
    whole.computeBoundingBox();
    poses[p.name] = {
      parts,
      whole,
      low,
      eyes,
      forward: fwd,
      up: V(...p.up),
      face: V(...p.nose),
      head: mid.clone().addScaledVector(fwd, -0.22),
      feet: p.feet.map((v) => V(...v)),
      elbow: V(...p.elbow),
      seat: p.seat && V(...p.seat),
      bounds: whole.boundingBox,
    };
  }
  return poses;
}
export const POSES = readFigure();
