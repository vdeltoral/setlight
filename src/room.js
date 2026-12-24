import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { at, axes, clamp, clampYaw, dimensions, face, find, rad, V, Y, deg } from "./setup.js";
import { LAYER } from "./engine.js";
const XYZ = { x: V(1, 0, 0), y: Y, z: V(0, 0, 1) };
const props = { x: "tilt", y: "yaw", z: "roll" };
const pivot = (o) => (o.type === "model" ? at(o).add(V(0, 1.1, 0)) : at(o));
const vec = (x = 0, y = 0) => new T.Vector2(x, y);
const ns = "http://www.w3.org/2000/svg";
function shape(root, tag, attrs) {
  const el = document.createElementNS(ns, tag);
  for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
  root.append(el);
  return el;
}
export function manual(o, key) {
  if (o.type === "camera") o.frame = "";
  if (["tilt", "yaw"].includes(key) && "track" in o) o.track = false;
  if (key === "y" && "grounded" in o) o.grounded = false;
}
export class Room {
  constructor(root, studio, api) {
    this.root = root;
    this.studio = studio;
    this.api = api;
    this.svg = root.querySelector("svg");
    this.r = new T.WebGLRenderer({
      canvas: root.querySelector("canvas"),
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.r.setClearColor(0x17191e);
    this.r.shadowMap.type = T.PCFShadowMap;
    this.camera = new T.PerspectiveCamera(36, 1, 0.08, 620);
    this.camera.layers.enable(LAYER.set);
    this.grid = new T.GridHelper(100, 100, 0x9ea6af, 0x9197a2);
    this.grid.position.y = -0.008;
    this.grid.layers.set(LAYER.set);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.18;
    this.studio.scene.add(this.grid);
    this.ray = new T.Raycaster();
    this.ray.layers.mask = this.camera.layers.mask;
    this.orbit = new OrbitControls(this.camera, root);
    this.orbit.maxPolarAngle = Math.PI * 0.499;
    this.orbit.minDistance = 1;
    this.orbit.maxDistance = 310;
    this.orbit.addEventListener("change", () => {
      this.camera.position.y = Math.max(0.08, this.camera.position.y);
      this.dirty();
    });
    this.orbit.addEventListener("start", () => {
      this.fixed = null;
      this.api.orbit();
    });
    root.addEventListener("pointerdown", (e) => this.down(e), true);
    root.addEventListener("pointermove", (e) => this.move(e), true);
    for (const k of ["pointerup", "pointercancel", "lostpointercapture"])
      root.addEventListener(k, (e) => this.up(e), true);
    root.addEventListener("dblclick", (e) => {
      if (!this.pick(e)) this.angle("room");
    });
    this.resize();
  }
  resize() {
    this.w = this.root.clientWidth;
    this.h = this.root.clientHeight;
    if (!this.w || !this.h) return;
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.r.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    if (this.fixed) this.angle(this.fixed);
    this.dirty();
  }
  angle(mode) {
    this.fixed = mode;
    const s = this.api.state(),
      m = s.model,
      center = at(m).add(V(-0.35, 3.86, 0.88));
    const close = s.gear.some((o) => o.type === "flat"),
      az = close ? 8 : { window: 19, white: 25, cross: 42, single: 40 }[s.preset] || 58;
    const dir = V().setFromSphericalCoords(1, rad(67), rad(az));
    let dist = Math.max(22.8, 25.5 / this.camera.aspect);
    if (mode === "room" && ["window", "floor", "single", "cross", "white"].includes(s.preset)) {
      dist *= 1.14;
      center.z += 1.2;
    }
    if (mode === "top") {
      dir.set(0, 1, 0.0001);
      center.y = 0;
      dist = Math.max(25.5, 22 / this.camera.aspect);
    }
    if (mode === "front") {
      dir.set(0, 0.017, 1);
      center.y = 4.6;
    }
    if (mode === "side") dir.set(1, 0.13, 0).normalize();
    if (mode === "fit") {
      const box = new T.Box3();
      for (const part of this.studio.parts.values()) if (part.visible) box.expandByObject(part);
      const sphere = box.getBoundingSphere(new T.Sphere());
      center.copy(sphere.center);
      dist = (sphere.radius * 3.22) / Math.min(1, this.camera.aspect);
    }
    if (mode === "focus") {
      const o = find(s, this.api.id());
      if (!o || o.type === "paper") return this.angle("room");
      center.copy(pivot(o));
      if (o.type === "model") center.y = 3;
      dist = (o.type === "camera" ? 5 : 14) / Math.min(1, this.camera.aspect);
    }
    if (mode === "light") {
      const o = find(s, this.api.id());
      if (o?.type !== "light") return this.angle("room");
      center.copy(at(o)).addScaledVector(axes(o).forward, at(o).distanceTo(face(s)));
      dir.copy(axes(o).forward).negate();
      dist = Math.max(1, at(o).distanceTo(center) - 0.1);
    }
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.orbit.update();
    this.dirty();
  }
  dirty() {
    if (this.scheduled) return;
    this.scheduled = requestAnimationFrame(() => {
      this.scheduled = 0;
      if (!this.w || !this.h) return;
      this.camera.updateMatrixWorld();
      this.grid.visible = this.api.guides();
      this.studio.drawRoom(this.r, this.camera);
      this.overlay();
    });
  }
  project(point) {
    const p = point.clone().project(this.camera);
    return vec((p.x + 1) * 0.5 * this.w, (1 - p.y) * 0.5 * this.h);
  }
  px(point) {
    return Math.max(
      0.0001,
      (2 * Math.tan(rad(18)) * -point.clone().applyMatrix4(this.camera.matrixWorldInverse).z) / this.h,
    );
  }
  line(a, b, cls, extra = {}) {
    return shape(this.svg, "line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls, ...extra });
  }
  label(pt, str, cls = "measure") {
    const w = 7 * str.length + 15;
    if (pt.x < -10 || pt.x > this.w + 10 || pt.y < 0 || pt.y > this.h) return;
    const g = shape(this.svg, "g", {
      class: cls,
      transform:
        "translate(" + clamp(pt.x, w * 0.5, this.w - w * 0.5) + " " + clamp(pt.y, 12, this.h - 12) + ")",
    });
    shape(g, "rect", { x: -w / 2, y: -11, width: w, height: 22, rx: 5 });
    shape(g, "text", { x: 0, y: 4, "text-anchor": "middle" }).textContent = str;
  }
  overlay() {
    const s = this.api.state(),
      o = find(s, this.api.id());
    this.svg.replaceChildren();
    if (this.fixed === "light" || !o || o.type === "paper" || (o.enabled === false && o.type !== "light"))
      return;
    const v = pivot(o),
      p = this.project(v);
    if (Math.abs(v.clone().project(this.camera).z) > 1) return;
    const k = this.px(v),
      r = clamp(Math.min(this.w, this.h) * 0.13, 43, 73);
    const guides = this.api.guides();
    if (guides && o.type !== "model") {
      const a = this.project(V(o.x, 0, o.z)),
        b = this.project(V(s.model.x, 0, s.model.z));
      this.line(a, b, "floorline");
      this.line(p, a, "floorline");
      shape(this.svg, "ellipse", { cx: a.x, cy: a.y, rx: 6, ry: 3.5, class: "origin" });
      const f = face(s),
        distance = f.distanceTo(v);
      if (o.type === "light" || o.type === "camera") {
        const { forward: n, right, up } = axes(o);
        const end = v.clone().addScaledVector(n, distance),
          q = this.project(end);
        const color = o.type === "camera" ? "optical" : "beam";
        if (o.type === "light") {
          const dim = dimensions(o),
            points = [];
          for (let i = 0; i < dim.sides; i++) {
            const a = ((i + 0.5) * Math.PI * 2) / dim.sides,
              scale = dim.sides === 4 ? Math.SQRT2 : 1;
            const e = this.project(
              v
                .clone()
                .addScaledVector(right, Math.cos(a) * dim.width * scale * 0.5)
                .addScaledVector(up, Math.sin(a) * dim.height * scale * 0.5),
            );
            points.push(e.x + "," + e.y);
            if (i % Math.max(1, Math.floor(dim.sides / 4)) === 0) this.line(e, q, "feather");
          }
          shape(this.svg, "polygon", { points: points.join(" "), class: "rim" });
        } else {
          const { fov, aspect } = this.api.camera(),
            h = distance * Math.tan(rad(fov) / 2);
          const pts = [];
          for (const [x, y] of [
            [1, 1],
            [-1, 1],
            [-1, -1],
            [1, -1],
          ]) {
            const corner = this.project(
              end
                .clone()
                .addScaledVector(right, x * h * aspect)
                .addScaledVector(up, y * h),
            );
            this.line(p, corner, "optical");
            pts.push(corner.x + "," + corner.y);
          }
          shape(this.svg, "polygon", { points: pts.join(" "), class: "optical" });
        }
        this.line(p, q, color);
        shape(this.svg, "circle", { cx: q.x, cy: q.y, r: 4, class: color });
      }
      if (a.distanceTo(b) > 95)
        this.label(a.clone().lerp(b, 0.48), this.api.length(Math.hypot(o.x - s.model.x, o.z - s.model.z)));
      if (a.distanceTo(p) > 140) this.label(p.clone().lerp(a, 0.47).add(vec(44, 0)), this.api.length(o.y));
    }
    if (this.api.mode() === "rotate") {
      for (const axis of ["y", "x", "z"]) {
        if (o.type === "model" && axis !== "y") continue;
        const { right, up, forward } = axes(o);
        const [a, b] = axis === "y" ? [XYZ.x, XYZ.z] : axis === "x" ? [forward, up] : [right, up];
        const path = [];
        for (let i = 0; i <= 80; i++) {
          const theta = (i * Math.PI) / 40;
          const q = this.project(
            v
              .clone()
              .addScaledVector(a, Math.cos(theta) * k * r)
              .addScaledVector(b, Math.sin(theta) * k * r),
          );
          path.push(q.x + "," + q.y);
        }
        for (const cls of ["ring " + axis, "grab"])
          shape(this.svg, "polyline", { points: path.join(" "), class: cls, "data-axis": axis });
      }
    } else {
      for (const [axis, d] of Object.entries(XYZ)) {
        if (axis === "y" && o.type === "model") continue;
        const to = this.project(v.clone().addScaledVector(d, k * r));
        if (to.distanceTo(p) < 16) continue;
        const direction = to.clone().sub(p).normalize(),
          q = p.clone().addScaledVector(direction, r);
        this.line(p, q, "axis " + axis);
        this.line(p, q, "grab", { "data-axis": axis });
        const g = shape(this.svg, "g", {
          transform: "translate(" + q.x + " " + q.y + ")",
          "data-axis": axis,
          class: "knob " + axis,
        });
        shape(g, "circle", { r: 10 });
        shape(g, "text", { "text-anchor": "middle", y: 4 }).textContent = axis.toUpperCase();
      }
    }
    shape(this.svg, "circle", { cx: p.x, cy: p.y, r: 6, class: "hub", "data-axis": "all" });
  }
  rayAt(e) {
    const b = this.root.getBoundingClientRect();
    this.ray.setFromCamera(
      vec(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2),
      this.camera,
    );
    return this.ray.ray;
  }
  pick(e) {
    this.rayAt(e);
    const hit = this.ray.intersectObjects(
      [...this.studio.parts.values()].filter((g) => g.visible),
      true,
    )[0];
    return hit?.object.userData.owner;
  }
  down(e) {
    if (e.button !== 0 || this.drag) return;
    const axis = e.target.closest("[data-axis]")?.dataset.axis;
    const id = axis ? this.api.id() : this.pick(e);
    if (!id || id === "paper") {
      if (id === "paper") this.paperClick = vec(e.clientX, e.clientY);
      this.fixed = null;
      return;
    }
    e.stopImmediatePropagation();
    this.api.select(id);
    const o = find(this.api.state(), id);
    this.root.setPointerCapture(e.pointerId);
    const p = pivot(o),
      origin = this.project(p),
      start = vec(e.clientX, e.clientY);
    const moveUp = e.shiftKey && o.type !== "model";
    const rotate = e.altKey || e.ctrlKey || this.api.mode() === "rotate";
    const lock = axis && axis !== "all" ? axis : moveUp ? "y" : null;
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(Y, p);
    const v = this.rayAt(e).intersectPlane(plane, V());
    this.api.begin();
    this.drag = { pointer: e.pointerId, lock, rotate, origin, start, o, old: { ...o }, p, plane, v };
    this.root.classList.add("drag");
  }
  move(e) {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    const { start, lock, rotate, old, o, p, plane, v, origin } = d;
    const delta = vec(e.clientX, e.clientY).sub(start);
    if (delta.length() < 2 && !d.moved) return;
    d.moved = true;
    const snap = this.api.snap() || e.metaKey;
    const round = (val, step) => (snap ? Math.round(val / step) * step : val);
    if (rotate) {
      const apply = (key, diff) => {
        manual(o, key);
        const value = round(old[key] + diff, 5);
        o[key] = key === "tilt" ? clamp(value, -90, 90) : clampYaw(value);
      };
      if (lock) {
        const b = this.root.getBoundingClientRect();
        const a = start.clone().sub(vec(b.left, b.top)).sub(origin),
          q = a.clone().add(delta);
        apply(props[lock], deg(Math.atan2(a.cross(q), a.dot(q))) * (lock === "x" ? -1 : 1));
      } else {
        apply("yaw", delta.x * 0.55);
        if (o.type !== "model") apply("tilt", -delta.y * 0.55);
      }
    } else if (lock) {
      const direction = this.project(p.clone().add(XYZ[lock])).sub(origin);
      const shift =
        direction.lengthSq() < 1 ? -delta.y * this.px(p) : delta.dot(direction) / direction.lengthSq();
      manual(o, lock);
      o[lock] = round(old[lock] + shift, 0.25);
    } else {
      this.rayAt(e);
      const q = this.ray.ray.intersectPlane(plane, V());
      const diff =
        q && v && Math.abs(this.ray.ray.direction.y) > 0.1
          ? q.sub(v)
          : V(delta.x, 0, delta.y)
              .applyAxisAngle(Y, this.orbit.getAzimuthalAngle())
              .multiplyScalar(this.px(p));
      manual(o, "x");
      o.x = round(old.x + diff.x, 0.25);
      o.z = round(old.z + diff.z, 0.25);
    }
    this.api.change();
  }
  up(e) {
    if (this.paperClick) {
      if (e.type === "pointerup" && this.paperClick.distanceTo(vec(e.clientX, e.clientY)) < 4)
        this.api.select("paper");
      this.paperClick = null;
    }
    if (this.drag?.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    this.finish(e.type === "pointercancel");
  }
  finish(cancel = false) {
    if (!this.drag) return;
    const id = this.drag.pointer;
    this.drag = null;
    if (this.root.hasPointerCapture(id)) this.root.releasePointerCapture(id);
    this.root.classList.remove("drag");
    this.api.end(cancel);
  }
}
