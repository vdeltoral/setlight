// Pack the raw mesh from figure.py into assets/figure.bin.
// Vertices are renumbered in drawing order, then indices and positions are
// stored as small differences so gzip can find the repetition.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const raw = readFileSync(process.argv[2] || "tests/.cache/figure.raw");
const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
const size = new DataView(buf).getUint32(0, true);
const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)));
const count = head.triangles.reduce((a, b) => a + b) * 3;
let at = 4 + size;
const index = new Uint32Array(buf, at, count);
at += count * 4;
const coarse = new Uint32Array(buf, at, head.coarse * 3);
at += head.coarse * 12 + head.vertices * 2; // skip arm weights

const order = new Map();
for (const list of [index, coarse]) for (const v of list) if (!order.has(v)) order.set(v, order.size);
const vertices = [...order.keys()];

const poses = [],
  streams = [];
let base; // the chin-up pose differs from standing only above the neck
for (const pose of head.poses) {
  const q = new Uint16Array(buf, at, head.vertices * 3);
  at += q.byteLength;
  if (pose.name === "lie") continue;
  poses.push(pose);
  base ??= q;
  const from = pose.name === "chin" ? base : null;
  for (let axis = 0; axis < 3; axis++) {
    const lo = new Uint8Array(vertices.length),
      hi = new Uint8Array(vertices.length);
    let last = 0;
    vertices.forEach((v, i) => {
      const value = q[v * 3 + axis] - (from ? from[v * 3 + axis] : 0),
        d = ((value - last) << 16) >> 16,
        z = ((d << 1) ^ (d >> 15)) & 0xffff;
      lo[i] = z & 255;
      hi[i] = z >> 8;
      last = value;
    });
    streams.push(lo, hi);
  }
}
const varint = (out, n) => {
  while (n > 127) {
    out.push((n & 127) | 128);
    n >>>= 7;
  }
  out.push(n);
};
const indices = [];
let next = 0;
for (const list of [index, coarse])
  for (const v of list) {
    const i = order.get(v);
    varint(indices, next - i);
    if (i === next) next++;
  }
const { triangles, lo, hi } = head;
const text = Buffer.from(
  JSON.stringify({
    vertices: vertices.length,
    triangles,
    coarse: head.coarse,
    poses,
    lo,
    hi,
    indices: indices.length,
  }),
);
const length = Buffer.alloc(4);
length.writeUInt32LE(text.length);
const packed = gzipSync(Buffer.concat([length, text, Buffer.from(indices), ...streams]), { level: 9 });
writeFileSync("assets/figure.bin", packed);
console.log(raw.length, "→", packed.length, "bytes,", vertices.length, "vertices");
