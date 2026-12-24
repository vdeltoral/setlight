import * as T from "three";
import { LAYER as L, MAT, surface } from "./engine.js";
import { at, axes, rotate, Y, V, dimensions, rad, temperature, energy, face, modelScale } from "./setup.js";
import { POSES } from "./figure.js";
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
function buildFigure(g, o) {
  const p = POSES[o.pose];
  const looks = [
    look(o.skin, { id: MAT.skin, rough: 0.49, spec: 0.031 }),
    look(o.suit, { id: MAT.suit, rough: 0.77, spec: 0.026, side: T.DoubleSide }),
    look(o.hair, { id: MAT.hair, rough: 0.49, spec: 0.04, side: T.DoubleSide }),
    look(0xffffff, { id: MAT.eye }),
  ];
  p.parts.forEach((geo, i) => {
    mesh(g, geo, looks[i], VISIBLE).userData.keep = true;
  });
  for (const [geo, layer] of [
    [p.whole, L.fine],
    [p.low, L.coarse],
  ])
    mesh(g, geo, 0, [layer]).userData.keep = true;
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
function buildPaper(g, o) {
  const w = o.width,
    pts = [
      [0, 9.3],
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
    look(o.color, { rough: 0.96, spec: 0.012, side: T.DoubleSide, noShadow: true }),
    VISIBLE,
  );
  sweep.userData.room.roughness = 1;
  cyl(g, 0.135, 0.135, w + 0.05, 0, 9.34, -0.1, look(o.color, { noShadow: true }), VISIBLE, 40).rotation.z =
    Math.PI / 2;
  rod(g, V(-w / 2 - 0.45, 9.34, -0.1), V(w / 2 + 0.45, 9.34, -0.1), 0.05, metal, FX);
  for (const s of [-1, 1]) {
    const pole = group(g, s * (w / 2 + 0.3), 0, -0.1);
    tripod(pole, FX);
    pole.userData.height(9.37, 1.05);
    box(pole, 0.16, 0.19, 0.17, 0, 9.32, 0, black, FX);
  }
}
function buildLight(g, l) {
  const m = dimensions(l),
    w = m.width / 2,
    h = m.height / 2;
  const head = group(g),
    stand = group(g);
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
    cap.push(0, 0, 0, x * 0.978, y * 0.978, 0, f * w * Math.cos(t) * 0.978, f * h * Math.sin(t) * 0.978, 0);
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
  const panel = mesh(head, geo(cap), look(0xfefefe, { side: T.DoubleSide }), FX);
  panel.position.z = -0.015;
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
  tripod(stand, FX);
  const arm = l.boom ? rod(stand, V(), V(-l.boom, 0, 0), 0.036, metal, FX) : null;
  g.userData = { head, stand, panel, arm };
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
  if (o.type === "light") return [o.mod, o.size, o.boom].join();
  if (o.type === "camera") return "body";
  if (o.type === "model") return [o.pose, o.skin, o.suit, o.hair].join();
  if (o.type === "paper") return JSON.stringify(o);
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
    this.lamps = Array.from({ length: 12 }, () => {
      const light = add(this.scene, new T.SpotLight(0xffffff, 0, 20, 1.23, 0.65, 2));
      this.scene.add(light.target);
      return light;
    });
    this.scene.fog = new T.FogExp2(0x17191e, 0.019);
  }
  set(s) {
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
      if (o.type === "paper") continue;
      const { head, stand, panel } = g.userData;
      if (head) {
        head.position.copy(at(o));
        head.quaternion.copy(rotate(o));
        if (o.type === "camera") {
          if (o.landscape) head.rotateZ(Math.PI / 2);
          stand.position.set(o.x, 0, o.z);
          stand.userData.height(o.y - 0.19, Math.min(1.18, o.y * 0.26));
        } else {
          const dir = axes(o).forward;
          stand.position.copy(head.position).addScaledVector(dir, -dimensions(o).depth - 0.39);
          const h = stand.position.y;
          stand.position.x += o.boom;
          stand.position.y = 0;
          stand.userData.height(h, Math.min(1.15, h * 0.52));
          if (g.userData.arm) g.userData.arm.position.y = h;
          const power = energy(o, s.camera),
            t = temperature(o.kelvin),
            color = new T.Color(t.x, t.y, t.z).multiply(new T.Color(o.gel));
          const mat = panel.userData.room;
          mat.emissive
            .copy(color)
            .multiplyScalar(power > 0 ? Math.min(0.95, Math.sqrt(power * 0.006) + 0.2) : 0);
          mat.color.setScalar(power > 0 ? 0.28 : 0.12);
          const u = panel.material.uniforms;
          u.color.value.copy(power > 0 ? color : new T.Color(0.28, 0.28, 0.28));
          u.glow.value = power * 0.085;
          if (power > 0 && i < this.lamps.length) {
            const lamp = this.lamps[i++];
            lamp.color.copy(color);
            lamp.intensity = power * 0.52;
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
      world = this.parts.get("model").matrixWorld;
    this.face = face(s);
    this.eyes = p.eyes.map((v) => v.clone().applyMatrix4(world));
    this.forward = p.forward.clone().transformDirection(world);
    this.head = p.head.clone().applyMatrix4(world);
  }
  drawRoom(renderer, camera) {
    const swap = (m) => {
      if (m.userData.room) [m.material, m.userData.room] = [m.userData.room, m.material];
    };
    this.scene.traverse(swap);
    renderer.shadowMap.enabled = true;
    renderer.render(this.scene, camera);
    renderer.shadowMap.enabled = false;
    this.scene.traverse(swap);
  }
}
