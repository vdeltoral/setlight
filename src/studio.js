import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LAYER as L, MAT, surface } from "./engine.js";
import { at, axes, rotate, Y, V, dimensions, rad, temperature, energy, face, modelScale } from "./setup.js";
import { walls, panes, back, GLASS } from "./spaces.js";
import { weather, sunlit, roomSphere } from "./weather.js";
import { gridLimit } from "./emitters.js";
import { POSES, figure, garments, hairVolume, eyePatches } from "./figure.js";
const FX = [L.view, L.fixture],
  PROP = [L.view, L.caster],
  SET = [L.set],
  VISIBLE = [L.view];
const black = 0x191b20,
  metal = 0x505359;
export const finishes = { white: 0xeeeae4, black: 0x151517, silver: 0xc3c5c6, gold: 0xeab965 };
const add = (g, ...kids) => {
  g.add(...kids);
  return kids[0];
};
function group(g, x = 0, y = 0, z = 0) {
  const o = add(g, new T.Group());
  o.position.set(x, y, z);
  return o;
}
const look = (color, extra = {}) => ({ color, ...extra });
function mesh(g, geometry, opt, layers = PROP) {
  if (typeof opt !== "object") opt = { color: opt };
  const m = add(g, new T.Mesh(geometry, surface(opt)));
  m.layers.mask = 0;
  for (const layer of layers) m.layers.enable(layer);
  m.userData.room = new T.MeshStandardMaterial({
    color: opt.room ?? opt.color,
    side: opt.side ?? T.FrontSide,
    roughness: opt.rough ?? 0.7,
    metalness: opt.metal ?? 0,
  });
  m.castShadow = !opt.noShadow;
  m.receiveShadow = true;
  return m;
}
function box(g, w, h, d, x, y, z, opt, layers) {
  const o = mesh(g, new T.BoxGeometry(w, h, d), opt, layers);
  o.position.set(x, y, z);
  return o;
}
function cyl(g, top, bottom, h, x, y, z, opt, layers, sides = 24) {
  const o = mesh(g, new T.CylinderGeometry(top, bottom, h, sides), opt, layers);
  o.position.set(x, y, z);
  return o;
}
function rod(g, a, b, r, opt, layers) {
  const d = b.clone().sub(a);
  const o = cyl(g, r, r, d.length(), ...a.clone().lerp(b, 0.5).toArray(), opt, layers, 10);
  o.quaternion.setFromUnitVectors(Y, d.normalize());
  return o;
}
function tripod(g, layers, isCamera = false) {
  const steel = look(metal, { metal: 0.55, rough: 0.38 });
  const pole = cyl(g, 0.033, 0.05, 1, 0, 0.5, 0, steel, layers);
  const collars = [0.45, 0.76, 0.94].map((t) => [cyl(g, 0.064, 0.067, 0.085, 0, t, 0, black, layers), t]);
  const legs = [0, 1, 2].map((i) => {
    const a = (i * 2 * Math.PI) / 3;
    return {
      direction: V(Math.cos(a), 0, Math.sin(a)),
      leg: cyl(g, 0.033, 0.033, 1, 0, 0, 0, black, layers, 10),
      brace: cyl(g, 0.017, 0.017, 1, 0, 0, 0, steel, layers, 10),
      foot: cyl(g, 0.055, 0.056, 0.08, 0, 0.04, 0, black, layers),
    };
  });
  g.userData.struts = [pole, ...legs.map(({ leg }) => leg)];
  const span = (m, a, b) => {
    const delta = b.clone().sub(a);
    m.position.copy(a).lerp(b, 0.5);
    m.scale.y = delta.length();
    m.quaternion.setFromUnitVectors(Y, delta.normalize());
  };
  g.userData.height = (h, r) => {
    g.visible = h > 0.23;
    if (!g.visible) return;
    pole.scale.y = h;
    pole.position.y = h / 2;
    for (const [collar, t] of collars) collar.position.y = h * t;
    const pivot = isCamera ? h * 0.84 : Math.min(h * 0.7, 0.82);
    const top = V(0, pivot, 0);
    for (const { direction, leg, brace, foot } of legs) {
      foot.position.copy(direction).multiplyScalar(r).setY(0.04);
      span(leg, top, foot.position);
      span(brace, V(0, pivot * 0.42, 0), foot.position.clone().lerp(top, 0.39));
    }
  };
}
function buildCamera(g, c) {
  const head = group(g);
  box(head, 0.46, 0.53, 0.22, 0, 0, 0, black, SET);
  box(head, 0.13, 0.42, 0.16, -0.18, -0.04, 0.075, 0x242527, SET);
  box(head, 0.32, 0.27, 0.017, 0.025, -0.04, -0.114, look(0x5e7480, { metal: 0.5 }), SET);
  box(head, 0.13, 0.1, 0.085, 0, 0.17, -0.136, 0x121214, SET);
  for (const [z, r, h, color] of [
    [0.22, 0.14, 0.28, black],
    [0.33, 0.155, 0.1, metal],
    [0.45, 0.149, 0.16, black],
    [0.54, 0.158, 0.038, 0x79261f],
    [0.575, 0.152, 0.035, black],
    [0.59, 0.125, 0.01, 0x274264],
  ]) {
    cyl(head, r, r, h, 0, 0, z, color, SET, 36).rotation.x = Math.PI / 2;
  }
  const stand = group(g);
  tripod(stand, SET, true);
  g.userData = { head, stand };
}
function garment(m, o) {
  // Define the collar and sleeves in rest coordinates, independent of pose.
  const uniforms = {
    fabric: { value: new T.Color(o.suit) },
    neck: { value: garments[o.outfit].neck },
    sleeve: { value: garments[o.outfit].sleeve },
  };
  const fn = `
    varying vec3 restPoint;
    uniform vec3 fabric;
    uniform float neck,sleeve;
    float cloth(){
      float collar=neck+min(.17,1.2*restPoint.x*restPoint.x)+.095*(1.-smoothstep(-.2,.1,restPoint.z));
      if(neck>4.8)collar=neck;
      return (1.-smoothstep(collar-.004,collar+.004,restPoint.y))*smoothstep(sleeve-.008,sleeve+.008,restPoint.y);
    }
  `;
  for (const material of [m.material, m.userData.room]) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        "attribute vec3 rest; varying vec3 restPoint;\n" +
        shader.vertexShader.replace(/void main\(\)\s*\{/, "void main(){restPoint=rest;");
      shader.fragmentShader = fn + shader.fragmentShader;
      if (material.isShaderMaterial)
        shader.fragmentShader = shader.fragmentShader
          .replace("vec4(wp,id)", `vec4(wp,cloth()>.5 ? ${MAT.suit}. : id)`)
          .replace(
            "oPos = vec4(wp, materialId)",
            `
        if(cloth()>.5){ c=fabric; r=.79; s=.02; materialId=${MAT.suit}.; }
        oPos = vec4(wp, materialId)`,
          );
      else
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          "#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,fabric,cloth());",
        );
    };
  }
}
function buildFigure(g, o) {
  const p = figure(o);
  g.userData.eyePatches = eyePatches(p.parts[0]);
  const looks = [
    look(o.skin, { id: MAT.skin, rough: 0.49, spec: 0.031 }),
    look(o.suit, { id: MAT.suit, rough: 0.77, spec: 0.026, side: T.DoubleSide }),
    look(o.hair, { id: MAT.hair, rough: 0.49, spec: 0.04, side: T.DoubleSide }),
    look(0xffffff, { id: MAT.eye }),
  ];
  p.parts.forEach((geo, i) => {
    const part = mesh(g, geo, looks[i], VISIBLE);
    part.userData.keep = !p.custom;
    if (i === 0 && o.outfit !== "sleeveless") garment(part, o);
  });
  for (const [geo, layer] of [
    [p.whole, L.fine],
    [p.low, L.coarse],
  ])
    mesh(g, geo, 0, [layer]).userData.keep = !p.custom;
  if (["bob", "curly"].includes(o.hairstyle))
    mesh(g, hairVolume(p, o.hairstyle), { ...looks[2], hairStyle: o.hairstyle === "bob" ? 1 : 2 }, PROP);
  if (!p.seat) return;
  const { y: h, z } = p.seat;
  cyl(g, 0.58, 0.56, 0.13, 0, h - 0.065, z, 0x99694b, PROP, 40);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2;
    const pos = (t, k) => V(k * Math.cos(t), 0, z + k * Math.sin(t));
    rod(g, pos(a, 0.55).setY(0.04), pos(a, 0.43).setY(h - 0.1), 0.046, black, PROP);
    rod(g, pos(a, 0.51).setY(0.45), pos(a + Math.PI / 2, 0.51).setY(0.45), 0.026, black, PROP);
  }
}
// Cover a rectangle except for some holes, in upright strips. Nothing lies
// behind the glass, where it would flicker through from a distance.
function around({ x, y, width, height }, holes) {
  const out = [],
    top = y + height / 2;
  const edges = [
    x - width / 2,
    x + width / 2,
    ...holes.flatMap((h) => [h.x - h.width / 2, h.x + h.width / 2]),
  ];
  edges.sort((a, b) => a - b);
  for (let i = 1; i < edges.length; i++) {
    const [a, b] = [edges[i - 1], edges[i]],
      middle = (a + b) / 2;
    if (b - a < 1e-6 || Math.abs(middle - x) > width / 2) continue;
    let from = y - height / 2;
    const gap = (to) => {
      if (to - from > 1e-6) out.push([middle, (from + to) / 2, b - a, to - from]);
    };
    const over = holes.filter((h) => Math.abs(h.x - middle) < h.width / 2).sort((a, b) => a.y - b.y);
    for (const h of over) {
      gap(h.y - h.height / 2);
      from = h.y + h.height / 2;
    }
    gap(top);
  }
  return out;
}
// Batch the trim and panes by finish to keep large window banks inexpensive.
function buildWall(shell, wall) {
  const g = group(shell, ...wall.center.toArray());
  g.rotation.y = wall.yaw;
  g.userData.wall = wall;
  const batches = new Map();
  function rect(color, x, y, z, w, h) {
    if (!batches.has(color)) batches.set(color, []);
    const l = x - w / 2,
      r = x + w / 2,
      t = y + h / 2,
      b = y - h / 2;
    batches.get(color).push(l, b, z, r, b, z, r, t, z, l, b, z, r, t, z, l, t, z);
  }
  const trim = 0x373b40;
  const glass = panes(wall),
    whole = { x: 0, y: 0, width: wall.width, height: wall.height };
  for (const [x, y, w, h] of around(whole, wall.holes)) rect(wall.color, x, y, 0, w, h);
  rect(trim, 0, 0.06 - wall.height / 2, 0.01, wall.width, 0.12);
  rect(trim, 0, wall.height / 2 - 0.04, 0.01, wall.width, 0.08);
  for (const { x, y, width: w, height: h, kind } of wall.holes) {
    const inside = glass.filter((p) => Math.abs(p.x - x) < w / 2 && Math.abs(p.y - y) < h / 2);
    const frame = { x, y, width: w + 0.1, height: h + 0.1 };
    for (const strip of around(frame, inside))
      rect(trim, strip[0], strip[1], kind === "door" ? 0.02 : GLASS, ...strip.slice(2));
    if (kind === "door") {
      rect(0x9d8267, x, y, 0.035, w - 0.08, h - 0.08);
      rect(trim, x + w * 0.33, y - 0.18, 0.05, 0.24, 0.07);
      continue;
    }
  }
  for (const p of glass) rect("sky", p.x, p.y, GLASS, p.width, p.height);
  for (const [key, vertices] of batches) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    const sky = key === "sky",
      pane = mesh(g, geo, look(sky ? 0x393e46 : key, { noShadow: true, rough: 0.95 }), VISIBLE);
    if (sky) {
      g.userData.sky = pane;
      pane.userData.room.color.setScalar(0.055);
    }
  }
}
// Stop the sun in the studio view everywhere but at the glass. The view hides
// the walls nearest to it, so this shell stays out of sight and only casts.
function buildShutters(scene, room, list, sun) {
  const material = new T.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    side: T.DoubleSide,
    shadowSide: T.DoubleSide,
  });
  const parts = list.map((wall) => {
    const whole = { x: 0, y: 0, width: wall.width, height: wall.height };
    return mergeGeometries(
      around(whole, panes(wall)).map(([x, y, w, h]) => new T.PlaneGeometry(w, h).translate(x, y, 0)),
    )
      .rotateY(wall.yaw)
      .translate(...wall.center.toArray());
  });
  parts.push(
    new T.PlaneGeometry(room.width, room.length)
      .rotateX(Math.PI / 2)
      .translate(0, room.height, list[1].center.z),
  );
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const m = add(scene, new T.Mesh(geometry, material));
  m.layers.set(L.set);
  m.castShadow = true;
  m.raycast = () => {};
  // The work light shines through the walls.
  m.onBeforeShadow = (renderer, object, camera, shadowCamera) =>
    geometry.setDrawRange(0, shadowCamera === sun.shadow.camera ? Infinity : 0);
  return m;
}
function buildPaper(g, o) {
  const w = o.width,
    pts = [
      [0, o.y],
      [0, 0.95],
    ];
  for (let i = 1; i <= 24; i++) {
    const a = (i * Math.PI) / 48;
    pts.push([0.95 - 0.95 * Math.cos(a), 0.95 - 0.95 * Math.sin(a)]);
  }
  pts.push([o.length, 0]);
  const verts = [],
    idx = [];
  for (const [z, y] of pts) {
    const i = verts.length / 3;
    verts.push(-w / 2, y, z, w / 2, y, z);
    if (i) idx.push(i - 2, i, i - 1, i, i + 1, i - 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const sweep = mesh(
    g,
    geo,
    look(o.color, { id: MAT.paper, rough: 0.96, spec: 0.012, side: T.DoubleSide, noShadow: true }),
    PROP,
  );
  sweep.userData.room.roughness = 1;
  cyl(
    g,
    0.135,
    0.135,
    w + 0.05,
    0,
    o.y + 0.04,
    -0.1,
    look(o.color, { noShadow: true }),
    VISIBLE,
    40,
  ).rotation.z = Math.PI / 2;
  rod(g, V(-w / 2 - 0.45, o.y + 0.04, -0.1), V(w / 2 + 0.45, o.y + 0.04, -0.1), 0.05, metal, FX);
  for (const s of [-1, 1]) {
    const pole = group(g, s * (w / 2 + 0.3), 0, -0.1);
    tripod(pole, FX);
    pole.userData.height(o.y + 0.07, 1.05);
    box(pole, 0.16, 0.19, 0.17, 0, o.y + 0.02, 0, black, FX);
  }
}
// The cells show in the studio. In the photograph the diffuser itself dims
// with the angle, so solid walls would block the same light twice.
function buildGrid(head, rim) {
  const slats = [],
    depth = 0.05;
  for (const [across, along] of [
    ["x", "y"],
    ["y", "x"],
  ]) {
    const half = Math.max(...rim.map((p) => p[across])),
      count = Math.max(3, Math.round((2 * half) / 0.21));
    for (let i = 1; i < count; i++) {
      const at = half * ((2 * i) / count - 1),
        ends = [];
      rim.forEach((a, k) => {
        const b = rim[(k + 1) % rim.length];
        if (a[across] < at !== b[across] < at)
          ends.push(a[along] + ((at - a[across]) / (b[across] - a[across])) * (b[along] - a[along]));
      });
      const length = Math.abs(ends[1] - ends[0]),
        middle = (ends[0] + ends[1]) / 2;
      slats.push(
        across === "x"
          ? new T.BoxGeometry(0.014, length, depth).translate(at, middle, depth / 2)
          : new T.BoxGeometry(length, 0.014, depth).translate(middle, at, depth / 2),
      );
    }
  }
  mesh(head, mergeGeometries(slats), look(black, { noShadow: true }), SET);
  for (const slat of slats) slat.dispose();
}
function buildLight(g, l) {
  const m = dimensions(l),
    w = m.width / 2,
    h = m.height / 2;
  const head = group(g);
  const n = m.sides,
    verts = [],
    shell = [],
    cap = [],
    f = m.sides === 4 ? Math.SQRT2 : 1;
  const rim = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * (i + 0.5)) / n,
      t = (2 * Math.PI * (i + 1.5)) / n;
    const x = f * w * Math.cos(a),
      y = f * h * Math.sin(a);
    const v = V(x, y, 0),
      rear = V(0.22 * Math.cos(a), 0.22 * Math.sin(a), -m.depth);
    rim.push(v);
    verts.push(...v.toArray(), ...rear.toArray());
    const j = 2 * i,
      k = (2 * i + 2) % (2 * n);
    shell.push(j, j + 1, k, k, j + 1, k + 1);
    cap.push(0, 0, 0, x, y, 0, f * w * Math.cos(t), f * h * Math.sin(t), 0);
    if (n <= 16) rod(head, v, rear, 0.012, 0x55575a, FX);
  }
  const geo = (arr, index) => {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(arr, 3));
    if (index) geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  };
  const body = geo(verts, shell);
  mesh(head, n <= 16 ? body.toNonIndexed() : body, look(black, { side: T.DoubleSide, rough: 0.64 }), FX);
  if (n <= 16) body.dispose();
  for (let i = 0; i < n; i++) rod(head, rim[i], rim[(i + 1) % n], 0.018, 0x25262a, FX);
  const panel = mesh(head, geo(cap), look(0x909090, { side: T.DoubleSide }), FX);
  panel.layers.enable(L.caster);
  if (l.grid) buildGrid(head, rim);
  for (const [z, r, d, color] of [
    [0.07, 0.243, 0.14, metal],
    [0.4, 0.215, 0.65, black],
    [0.74, 0.22, 0.07, metal],
    [0.78, 0.18, 0.027, 0x252629],
  ]) {
    cyl(head, r, r, d, 0, 0, -m.depth - z, color, FX).rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 7; i++)
    cyl(head, 0.22, 0.22, 0.013, 0, 0, -m.depth - 0.52 - i * 0.026, 0x4b4e52, FX).rotation.x = Math.PI / 2;
  g.userData = { head, panel };
}
function buildProp(g, o) {
  const front = finishes[o.finish],
    back = o.finish === "black" ? finishes.white : finishes.black;
  if (o.type === "flat") {
    for (const sign of [-1, 1]) {
      const wing = group(g);
      wing.rotation.y = -sign * rad((180 - o.open) / 2);
      box(wing, 3, 6.8, 0.044, sign * 1.5, 0, 0.022, front);
      box(wing, 3, 6.8, 0.044, sign * 1.5, 0, -0.022, back);
    }
  } else if (o.type === "flag") box(g, 3, 4, 0.064, 0, 0, 0, front);
  else {
    const r = o.size / 24;
    cyl(
      g,
      r,
      r,
      0.028,
      0,
      0,
      0,
      look(front, { rough: o.finish === "white" ? 0.87 : 0.37, spec: 0.08, metal: 0.25 }),
      PROP,
      64,
    ).rotation.x = Math.PI / 2;
    mesh(g, new T.TorusGeometry(r, 0.034, 10, 64), black);
  }
}
function dispose(g) {
  g.traverse((m) => {
    if (!m.isMesh) return;
    if (!m.userData.keep) m.geometry.dispose();
    m.material.dispose();
    m.userData.room.dispose();
  });
  g.removeFromParent();
}
const signature = (o) => {
  if (o.type === "light") return [o.mod, o.size, !!o.grid].join();
  if (o.type === "camera") return "body";
  if (o.type === "model")
    return [o.pose, o.skin, o.suit, o.hair, o.face, o.build, o.hairstyle, o.outfit].join();
  if (o.type === "paper") return [o.color, o.width, o.length, o.y].join();
  return [o.finish, o.size, o.open].join();
};
export class Studio {
  constructor() {
    this.scene = new T.Scene();
    this.parts = new Map();
    const floor = mesh(
      this.scene,
      new T.PlaneGeometry(450, 450),
      look(0x666770, { id: MAT.floor, room: 0x393c43, noShadow: true }),
      VISIBLE,
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.012;
    this.floor = floor;
    const hemi = new T.HemisphereLight(0xfffcf8, 0xc0cedf, 1.14);
    const sky = new T.DirectionalLight(0xfff5e9, 1.45);
    sky.position.set(-5, 13, 8);
    sky.target.position.set(0, 0, 5);
    sky.castShadow = true;
    Object.assign(sky.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 0.1, far: 60 });
    sky.shadow.mapSize.set(1536, 1536);
    sky.shadow.normalBias = 0.02;
    sky.shadow.bias = -0.0002;
    sky.shadow.radius = 5;
    const edge = new T.DirectionalLight(0xc7dcff, 1.8);
    edge.position.set(2, 3, -9);
    this.scene.add(hemi, sky, sky.target, edge);
    this.sun = new T.DirectionalLight(0xffffff, 0);
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow, { normalBias: 0.02, bias: -0.0004, autoUpdate: false });
    this.scene.add(this.sun, this.sun.target);
    this.lamps = Array.from({ length: 12 }, () => {
      const light = add(this.scene, new T.SpotLight(0xffffff, 0, 20, 1.23, 0.65, 2));
      this.scene.add(light.target);
      return light;
    });
    this.scene.fog = new T.FogExp2(0x17191e, 0.019);
  }
  environment(room) {
    const { daylight, time, clouds, facing, ...layout } = room || {};
    const signature = JSON.stringify(layout);
    if (this.layout !== signature) {
      this.layout = signature;
      this.build(room);
    }
    this.outside(room);
  }
  build(room) {
    this.scene.fog.density = room ? 0.002 : 0.019;
    if (this.shell) dispose(this.shell);
    if (this.shutters) {
      this.shutters.geometry.dispose();
      this.shutters.material.dispose();
      this.shutters.removeFromParent();
      this.shutters = null;
    }
    this.shell = group(this.scene);
    this.floor.scale.set(room ? room.width / 450 : 1, room ? room.length / 450 : 1, 1);
    this.floor.position.z = room ? back + room.length / 2 : 0;
    if (!room) return;
    const ceiling = mesh(
      this.shell,
      new T.PlaneGeometry(room.width, room.length),
      look(0xd5d5d5, { noShadow: true }),
      VISIBLE,
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, room.height, this.floor.position.z);
    const list = walls(room);
    for (const wall of list) buildWall(this.shell, wall);
    this.shutters = buildShutters(this.scene, room, list, this.sun);
  }
  // Show the weather in the studio view. Its work lights stay on at night.
  outside(room) {
    const { sun } = this;
    // A light that comes and goes would rebuild every shader.
    sun.visible = sun.castShadow = !!room;
    sun.intensity = 0;
    sun.shadow.autoUpdate = false;
    if (!room) return;
    const { direction, sky, beam, tint, sun: light, aureole } = weather(room);
    const banks = this.shell.children.map((g) => g.userData).filter((g) => g.sky);
    const paint = (color, v) => color.setRGB(v.x, v.y, v.z).multiplyScalar(1 / Math.max(v.x, v.y, v.z));
    for (const { sky: pane, wall } of banks) {
      const level = (sky / 20000) * (1 - aureole * wall.forward.dot(direction));
      paint(pane.userData.room.emissive, tint).multiplyScalar(
        room.daylight * 0.0145 * Math.min(1.1, level ** 0.35),
      );
    }
    if (
      !beam ||
      !room.daylight ||
      !sunlit(
        banks.map((b) => b.wall),
        direction,
      ).length
    )
      return;
    const { center, radius } = roomSphere(room, back);
    paint(sun.color, light);
    sun.intensity = 4.5 * (beam / 64000) ** 0.4 * (room.daylight / 100) ** 0.4;
    sun.position.copy(center).addScaledVector(direction, radius + 1);
    sun.target.position.copy(center);
    sun.shadow.autoUpdate = true;
    const c = sun.shadow.camera;
    Object.assign(c, {
      left: -radius,
      right: radius,
      top: radius,
      bottom: -radius,
      near: 0.1,
      far: 2 * radius + 2,
    });
    c.updateProjectionMatrix();
  }
  set(s) {
    this.environment(s.room);
    const present = new Set();
    let i = 0;
    for (const o of [s.model, s.paper, s.camera, ...s.gear]) {
      present.add(o.id);
      let g = this.parts.get(o.id);
      const key = o.type + signature(o);
      if (!g || g.name !== key) {
        if (g) dispose(g);
        g = group(this.scene);
        g.name = key;
        if (o.type === "camera") buildCamera(g, o);
        else if (o.type === "model") buildFigure(g, o);
        else if (o.type === "paper") buildPaper(g, o);
        else if (o.type === "light") buildLight(g, o);
        else buildProp(g, o);
        this.parts.set(o.id, g);
        g.traverse((m) => {
          m.userData.owner = o.id;
        });
      }
      g.visible = o.enabled !== false || o.type === "light";
      if (o.type === "paper") {
        g.visible = o.visible;
        g.position.set(o.x, 0, o.z);
        g.rotation.y = rad(o.yaw);
        continue;
      }
      const { head, stand, panel } = g.userData;
      if (head) {
        head.position.copy(at(o));
        head.quaternion.copy(rotate(o));
        if (o.type === "camera") {
          if (o.landscape) head.rotateZ(Math.PI / 2);
          stand.position.set(o.x, 0, o.z);
          stand.userData.height(o.y - 0.19, Math.min(1.18, o.y * 0.26));
        } else {
          const dir = axes(o).forward,
            power = energy(o, s.camera),
            t = temperature(o.kelvin),
            color = new T.Color(t.x, t.y, t.z).multiply(new T.Color(o.gel));
          const mat = panel.userData.room;
          mat.emissive
            .copy(color)
            .multiplyScalar(power > 0 ? Math.min(0.95, Math.sqrt(power * 0.006) + 0.2) : 0);
          mat.color.setScalar(power > 0 ? 0.28 : 0.12);
          if (power > 0 && i < this.lamps.length) {
            const lamp = this.lamps[i++];
            lamp.color.copy(color);
            lamp.intensity = power * 0.52;
            lamp.angle = o.grid ? Math.atan(gridLimit(o)) : 1.23;
            lamp.position.copy(head.position).addScaledVector(dir, 0.15);
            lamp.target.position.copy(head.position).add(dir);
          }
        }
      } else {
        if (o.type === "model") g.scale.setScalar(modelScale(o));
        g.position.copy(at(o));
        g.quaternion.copy(rotate(o));
      }
    }
    // Every visible lamp costs time on every pixel, even at zero. Step the
    // number in use so that turning one light on rarely rebuilds the shaders.
    const budget = i <= 4 ? 4 : i <= 8 ? 8 : 12;
    this.lamps.forEach((lamp, n) => {
      if (n >= i) lamp.intensity = 0;
      lamp.visible = n < budget;
    });
    for (const [id, g] of this.parts)
      if (!present.has(id)) {
        dispose(g);
        this.parts.delete(id);
      }
    this.scene.updateMatrixWorld();
    const p = POSES[s.model.pose],
      model = this.parts.get("model"),
      world = model.matrixWorld;
    this.face = face(s);
    this.eyes = p.eyes.map((v) => v.clone().applyMatrix4(world));
    this.forward = p.forward.clone().transformDirection(world);
    this.skin = new T.Color(s.model.skin);
    this.patchPos = model.userData.eyePatches.map(({ p }) => p.clone().applyMatrix4(world));
    this.patchNor = model.userData.eyePatches.map(({ n }) => n.clone().transformDirection(world));
    this.head = p.head.clone().applyMatrix4(world);
  }
  emitters(sources) {
    // The visible diffuser and the sampled rays must agree, even after
    // a shutter change that leaves the room geometry intact.
    function bind(mesh, light) {
      const u = mesh.material.uniforms;
      u.emitting.value = !!light;
      if (!light) return;
      u.glow.value.copy(light.glow);
      u.kind.value = light.kind;
      u.cone.value.set(...light.cone);
      u.gobo.value = light.gobo || 0;
      u.goboScale.value = light.goboScale || 1;
      u.focus.value = light.focus || 1;
      u.bright.value.set(...(light.bright || [0, 0, 1, 0]));
      u.level.value = light.level || 1;
      u.grid.value = light.grid || 0;
      u.extent.value.set(...(light.extent || [1, 1]));
      if (light.kind !== 2) return;
      const { sun, ground, gradient, right, up, forward } = light;
      u.gradient.value = gradient;
      u.ground.value.copy(ground);
      u.sunGlow.value.setScalar(0);
      if (!sun) return;
      u.sunGlow.value.copy(sun.glow);
      const d = sun.direction;
      u.sunDirection.value.set(d.dot(right), d.dot(up), d.dot(forward));
    }
    for (const [id, part] of this.parts) {
      const { panel } = part.userData;
      if (panel)
        bind(
          panel,
          sources.find((l) => l.id === id),
        );
    }
    for (const {
      userData: { sky, wall },
    } of this.shell.children)
      if (sky)
        bind(
          sky,
          sources.find((l) => l.wall === wall.side),
        );
  }
  drawRoom(renderer, camera) {
    const swap = (m) => {
      if (m.userData.room) [m.material, m.userData.room] = [m.userData.room, m.material];
    };
    for (const panel of this.shell.children) {
      const wall = panel.userData.wall;
      panel.visible = !!wall && camera.position.clone().sub(wall.center).dot(wall.forward) > 0;
    }
    this.scene.traverse(swap);
    renderer.shadowMap.enabled = true;
    renderer.render(this.scene, camera);
    renderer.shadowMap.enabled = false;
    for (const panel of this.shell.children) panel.visible = true;
    this.scene.traverse(swap);
  }
}
