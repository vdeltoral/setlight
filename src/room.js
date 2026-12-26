import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  at,
  axes,
  clamp,
  clampYaw,
  dimensions,
  beamAngle,
  roleNames,
  find,
  rad,
  V,
  Y,
  deg,
  aimable,
  aimAt,
  aimPoint,
  manual,
} from "./setup.js";
import { back } from "./spaces.js";
import { LAYER } from "./engine.js";
import { MAC } from "./keys.js";
const still = matchMedia("(prefers-reduced-motion: reduce)");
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
export class Room {
  constructor(root, studio, api) {
    this.root = root;
    this.studio = studio;
    this.api = api;
    this.svg = root.querySelector("svg");
    this.r = new T.WebGLRenderer({
      canvas: root.querySelector("canvas"),
      antialias: true,
      powerPreference: "high-performance",
    });
    this.scale = 1;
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
    this.orbit.maxDistance = 530;
    this.orbit.addEventListener("change", () => {
      if (this.orbiting) this.api.orbit();
      this.camera.position.y = Math.max(0.08, this.camera.position.y);
      this.dirty();
    });
    this.orbit.addEventListener("start", () => {
      this.orbiting = true;
    });
    this.orbit.addEventListener("end", () => {
      this.orbiting = false;
    });
    root.addEventListener(
      "pointerdown",
      (e) => {
        this.tween = null;
        this.down(e);
      },
      true,
    );
    root.addEventListener("wheel", () => (this.tween = null), { capture: true, passive: true });
    root.addEventListener("pointermove", (e) => this.move(e), true);
    root.addEventListener("pointerleave", () => {
      cancelAnimationFrame(this.hover);
      this.hover = 0;
      root.classList.remove("over-device");
    });
    for (const k of ["pointerup", "pointercancel", "lostpointercapture"])
      root.addEventListener(k, (e) => this.up(e), true);
    root.addEventListener("dblclick", (e) => {
      if (this.api.mode() !== "aim" && !e.target.closest("[data-handle],[data-axis]") && !this.pick(e))
        this.angle("room");
    });
    this.resize();
  }
  resize() {
    this.w = this.root.clientWidth;
    this.h = this.root.clientHeight;
    if (!this.w || !this.h) return;
    this.sharpen(1);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    if (this.fixed) this.angle(this.fixed, false);
    this.draw();
  }
  // Slower graphics chips drop resolution while things move, then recover it.
  sharpen(scale) {
    this.scale = scale;
    this.r.setPixelRatio(Math.max(1, Math.min(devicePixelRatio, 2) * scale));
    this.r.setSize(this.w, this.h, false);
  }
  pace(now) {
    requestAnimationFrame((next) => {
      this.lag = (this.lag || 0) * 0.8 + Math.min(100, next - now) * 0.2;
      if (this.lag > 30 && this.scale === 1 && devicePixelRatio > 1) {
        this.sharpen(0.55);
        this.draw();
      }
    });
    clearTimeout(this.rest);
    if (this.scale < 1)
      this.rest = setTimeout(() => {
        if (this.drag || this.orbiting) return this.dirty();
        this.sharpen(1);
        this.draw();
      }, 260);
  }
  // Glide to a preset angle so the set stays recognizable on the way.
  glide(center, dir, dist) {
    const start = performance.now(),
      from = this.orbit.target.clone(),
      a = new T.Spherical().setFromVector3(this.camera.position.clone().sub(from)),
      b = new T.Spherical().setFromVector3(dir).makeSafe();
    a.makeSafe();
    // Straight up has no heading. Keep the current one until the turn is over.
    const turn = ((b.theta - a.theta + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    this.tween = (now) => {
      const t = clamp((now - start) / 320, 0, 1),
        k = 1 - (1 - t) ** 4;
      this.orbit.target.lerpVectors(from, center, k);
      this.camera.position
        .setFromSphericalCoords(
          a.radius * (dist / a.radius) ** k,
          a.phi + (b.phi - a.phi) * k,
          a.theta + turn * k,
        )
        .add(this.orbit.target);
      if (t === 1) {
        this.tween = null;
        this.camera.position.copy(center).addScaledVector(dir, dist);
      }
      this.orbit.update();
    };
  }
  angle(mode, animate = !still.matches && this.painted) {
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
    if (s.room && ["room", "top", "front", "side", "fit"].includes(mode)) {
      const { width, length, height } = s.room;
      center.set(0, mode === "top" ? 0 : height * 0.33, back + length / 2);
      if (mode === "room" || mode === "fit") dir.setFromSphericalCoords(1, rad(60), rad(38));
      // Fit all eight corners in the viewport at the selected angle.
      const right = Y.clone().cross(dir).normalize(),
        up = dir.clone().cross(right).normalize();
      dist = 0;
      for (const x of [-width / 2, width / 2])
        for (const y of [0, height])
          for (const z of [back, back + length]) {
            const d = V(x, y, z).sub(center);
            const span = Math.max(Math.abs(d.dot(up)), Math.abs(d.dot(right)) / this.camera.aspect);
            dist = Math.max(dist, d.dot(dir) + (span * 1.09) / Math.tan(rad(this.camera.fov / 2)));
          }
    } else if (mode === "fit") {
      const box = new T.Box3();
      for (const part of this.studio.parts.values()) if (part.visible) box.expandByObject(part);
      const sphere = box.getBoundingSphere(new T.Sphere());
      center.copy(sphere.center);
      dist = (sphere.radius * 3.22) / Math.min(1, this.camera.aspect);
    }
    if (mode === "focus") {
      const o = find(s, this.api.id());
      if (!o || o.visible === false) return this.angle("room");
      center.copy(pivot(o));
      if (o.type === "model") center.y = 3;
      dist = (o.type === "camera" ? 5 : 14) / Math.min(1, this.camera.aspect);
    }
    if (mode === "light") {
      const o = find(s, this.api.id());
      if (o?.type !== "light") return this.angle("room");
      center.copy(aimPoint(s, o));
      dir.copy(axes(o).forward).negate();
      dist = Math.max(1, at(o).distanceTo(center) - 0.1);
    }
    this.tween = null;
    if (animate) this.glide(center, dir.normalize(), dist);
    else {
      this.orbit.target.copy(center);
      this.camera.position.copy(center).addScaledVector(dir, dist);
      this.orbit.update();
    }
    this.dirty();
  }
  dirty() {
    if (this.scheduled) return;
    this.scheduled = requestAnimationFrame((now) => {
      this.scheduled = 0;
      if (!this.w || !this.h) return;
      this.pace(now);
      this.tween?.(now);
      this.draw();
      if (this.tween) this.dirty();
    });
  }
  draw() {
    if (!this.w || !this.h || !this.api.tools) return;
    this.painted = true;
    const room = this.api.state().room;
    const shape = room && [room.width, room.length, room.height].join();
    if (shape !== this.roomShape) {
      this.roomShape = shape;
      if (this.fixed && ["room", "top", "front", "side", "fit"].includes(this.fixed))
        this.angle(this.fixed, false);
    }
    // Depth has a limited range. Spend it on the set, not on the way there.
    this.camera.near = clamp(this.orbit.getDistance() * 0.01, 0.08, 5);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.grid.visible = this.api.guides();
    if (this.gridWidth !== (room?.width ?? 100) || this.gridLength !== (room?.length ?? 100)) {
      this.gridWidth = room?.width ?? 100;
      this.gridLength = room?.length ?? 100;
      const x = this.gridWidth / 2,
        z = this.gridLength / 2;
      const points = [];
      for (let i = -Math.floor(x); i <= x; i++) points.push(V(i, 0, -z), V(i, 0, z));
      for (let i = -Math.floor(z); i <= z; i++) points.push(V(-x, 0, i), V(x, 0, i));
      this.grid.geometry.dispose();
      this.grid.geometry = new T.BufferGeometry().setFromPoints(points);
      this.grid.material.vertexColors = false;
      this.grid.material.color.set(0x9197a2);
      this.grid.material.needsUpdate = true;
    }
    this.grid.position.z = room ? back + room.length / 2 : 0;
    this.studio.drawRoom(this.r, this.camera);
    this.overlay();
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
    return g;
  }
  zoomHandles(o, end, corners) {
    const q = this.project(end);
    const tip =
      o.type === "camera" ? "Focal length · " + o.lens + " mm" : "Beam angle · " + beamAngle(o) + "°";
    const drawn = [];
    for (const { point, corner } of corners) {
      const arm = corner.clone().sub(q);
      if (arm.length() < 21 || drawn.some((v) => v.distanceTo(corner) < 17)) continue;
      drawn.push(corner);
      const g = shape(this.svg, "g", {
        class: "zoom-handle " + o.type,
        transform: "translate(" + corner.x + " " + corner.y + ")",
        "data-handle": "zoom",
        "data-tip": tip,
        style: "cursor:" + (arm.x * arm.y > 0 ? "nwse-resize" : "nesw-resize"),
      });
      g.zoom = { arm, depthRatio: this.px(point) / this.px(end) };
      shape(g, "rect", { x: -11, y: -11, width: 22, height: 22, fill: "transparent" });
      shape(g, "rect", { x: -4, y: -4, width: 8, height: 8, rx: 1.5, class: "grip" });
    }
  }
  beam(o, p, end, right, up) {
    const radius = at(o).distanceTo(end) * Math.tan(rad(beamAngle(o) / 2));
    const corners = [],
      points = [];
    for (let i = 0; i < 64; i++) {
      const angle = ((i + 8) * Math.PI) / 32;
      const point = end
        .clone()
        .addScaledVector(right, radius * Math.cos(angle))
        .addScaledVector(up, radius * Math.sin(angle));
      if (Math.abs(point.clone().project(this.camera).z) > 1) return;
      const corner = this.project(point);
      points.push(corner.x + "," + corner.y);
      if (i % 16 === 0) corners.push({ point, corner });
    }
    for (const { corner } of corners) this.line(p, corner, "feather");
    shape(this.svg, "polygon", { points: points.join(" "), class: "beam-width" });
    this.zoomHandles(o, end, corners);
  }
  overlay() {
    const s = this.api.state(),
      o = find(s, this.api.id());
    this.svg.replaceChildren();
    this.root.classList.toggle("aiming", this.api.mode() === "aim");
    if (
      this.api.editingRoom?.() ||
      this.fixed === "light" ||
      !o ||
      o.visible === false ||
      (o.enabled === false && o.type !== "light")
    )
      return this.api.tools.layout(o);
    const aiming = this.api.mode() === "aim" && aimable(o);
    const v = pivot(o),
      p = this.project(v);
    if (Math.abs(v.clone().project(this.camera).z) > 1) return this.api.tools.layout(o);
    const k = this.px(v),
      r = clamp(Math.min(this.w, this.h) * 0.13, 43, 73);
    const guides = this.api.guides();
    const end = aimable(o) && (guides || aiming) ? aimPoint(s, o) : null;
    const labels = [];
    if (guides && o.type !== "model") {
      const a = this.project(V(o.x, 0, o.z)),
        b = this.project(V(s.model.x, 0, s.model.z));
      this.line(a, b, "floorline");
      this.line(p, a, "floorline");
      shape(this.svg, "ellipse", { cx: a.x, cy: a.y, rx: 6, ry: 3.5, class: "origin" });
      if (a.distanceTo(b) > 95)
        labels.push([a.clone().lerp(b, 0.48), this.api.length(Math.hypot(o.x - s.model.x, o.z - s.model.z))]);
      if (a.distanceTo(p) > 140) labels.push([p.clone().lerp(a, 0.47).add(vec(44, 0)), this.api.length(o.y)]);
    }
    if (end && end.clone().project(this.camera).z <= 1) {
      const { right, up } = axes(o);
      const q = this.project(end);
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
          if (!beamAngle(o) && i % Math.max(1, Math.floor(dim.sides / 4)) === 0) this.line(e, q, "feather");
        }
        shape(this.svg, "polygon", { points: points.join(" "), class: "rim" });
        if (beamAngle(o)) this.beam(o, p, end, right, up);
      } else {
        const { fov, aspect } = this.api.camera(),
          h = v.distanceTo(end) * Math.tan(rad(fov) / 2);
        const pts = [];
        const corners = [];
        for (const [x, y] of [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ]) {
          const point = end
            .clone()
            .addScaledVector(right, x * h * aspect)
            .addScaledVector(up, y * h);
          const corner = this.project(point);
          this.line(p, corner, "optical");
          pts.push(corner.x + "," + corner.y);
          corners.push({ point, corner });
        }
        shape(this.svg, "polygon", { points: pts.join(" "), class: "optical" });
        this.zoomHandles(o, end, corners);
      }
      this.line(p, q, color);
      if (aiming) this.axes(end, q, Math.min(58, r), true, false, p);
      const g = shape(this.svg, "g", {
        transform: "translate(" + q.x + " " + q.y + ")",
        class: "target " + o.type,
        "data-handle": "target",
        "data-tip": o.type === "camera" ? "Aim camera" : "Aim light",
      });
      shape(g, "circle", { r: 16, fill: "transparent" });
      shape(g, "circle", { r: 8, class: "reticle" });
      shape(g, "path", { d: "M-12 0h6M6 0h6M0-12v6M0 6v6", stroke: "currentColor", "stroke-width": 1.8 });
      shape(g, "circle", { r: 1.8, fill: "currentColor" });
      if (this.drag?.zoom)
        this.label(q.clone().add(vec(0, -30)), o.type === "camera" ? o.lens + " mm" : beamAngle(o) + "°");
    }
    if (this.api.mode() === "rotate") {
      for (const axis of ["y", "x", "z"]) {
        if (["paper", "model"].includes(o.type) && axis !== "y") continue;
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
    } else if (!aiming) this.axes(v, p, r, false, false, end && this.project(end));
    // Readouts sit over the beam lines and under the handles.
    const handles = this.svg.querySelector(".axis,.ring,.zoom-handle,.target");
    for (const [point, text] of labels) {
      const g = this.label(point, text);
      if (g && handles) handles.before(g);
    }
    this.moveHandle(o, p, end);
    this.api.tools.layout(o, p, end, r);
  }
  moveHandle(o, p, end) {
    // Keep the two handles reachable even when looking directly down a beam.
    const grip = p.clone();
    const target = this.svg.querySelector(".target");
    if (target) {
      const q = this.project(end);
      if (p.distanceTo(q) < 38) {
        const obstacles = Array.from(this.svg.querySelectorAll(".knob,.zoom-handle"), (g) => {
          const { e, f } = g.transform.baseVal.getItem(0).matrix;
          return vec(e, f);
        });
        let best = Infinity;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          const candidate = q.clone().add(vec(Math.cos(a) * 44, Math.sin(a) * 44));
          if (candidate.x < 17 || candidate.x > this.w - 17 || candidate.y < 17 || candidate.y > this.h - 17)
            continue;
          const score =
            candidate.distanceTo(p) +
            obstacles.reduce((total, b) => total + Math.max(0, 34 - candidate.distanceTo(b)) * 10, 0);
          if (score < best) {
            best = score;
            grip.copy(candidate);
          }
        }
        this.line(p, grip, "target-leader");
      }
      this.svg.append(target);
    }
    const move = shape(this.svg, "g", {
      transform: "translate(" + grip.x + " " + grip.y + ")",
      class: "move-grip",
      "data-axis": "all",
      "data-handle": "move",
      "data-tip": "Move " + roleNames[o.type].toLowerCase() + "  ·  Shift to raise or lower",
    });
    shape(move, "circle", { r: 19, fill: "transparent" });
    shape(move, "circle", { r: 12, class: "hub" });
    shape(move, "path", { d: "M-7 0H7M0-7V7M-4 -3 -7 0 -4 3M4 -3 7 0 4 3M-3 -4 0 -7 3 -4M-3 4 0 7 3 4" });
  }
  axes(v, p, r, target, horizontal, other) {
    const k = this.px(v);
    const placed = other ? [other] : [];
    for (const [axis, d] of Object.entries(XYZ)) {
      if (axis === "y" && horizontal) continue;
      const to = this.project(v.clone().addScaledVector(d, k * r));
      if (to.distanceTo(p) < 16) continue;
      const direction = to.clone().sub(p).normalize(),
        q = p.clone().addScaledVector(direction, r);
      if (placed.some((point) => point.distanceTo(q) < 27)) q.copy(p).addScaledVector(direction, -r);
      placed.push(q);
      this.line(p, q, "axis " + axis);
      const attrs = target ? { "data-handle": "target", "data-axis": axis } : { "data-axis": axis };
      this.line(p, q, "grab", attrs);
      const g = shape(this.svg, "g", {
        transform: "translate(" + q.x + " " + q.y + ")",
        ...attrs,
        class: "knob " + axis,
      });
      shape(g, "circle", { r: 10 });
      shape(g, "text", { "text-anchor": "middle", y: 4 }).textContent = axis.toUpperCase();
    }
  }
  rayAt(e) {
    const b = this.root.getBoundingClientRect();
    this.ray.setFromCamera(
      vec(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2),
      this.camera,
    );
    return this.ray.ray;
  }
  hit(e, floor = false) {
    this.rayAt(e);
    const objects = [...this.studio.parts.values()].filter((g) => g.visible);
    if (floor) objects.push(this.studio.floor);
    return this.ray.intersectObjects(objects, true)[0];
  }
  // Give thin poles, tripod legs and narrow heads a stable hit area at any map scale.
  nearbyDevice(e) {
    const b = this.root.getBoundingClientRect();
    const pointer = vec(e.clientX - b.left, e.clientY - b.top);
    let distance = e.pointerType === "touch" ? 16 : 10,
      closest;
    const test = (id, a, b) => {
      if (Math.abs(a.clone().project(this.camera).z) > 1 || Math.abs(b.clone().project(this.camera).z) > 1)
        return;
      const from = this.project(a),
        dir = this.project(b).sub(from);
      const t = clamp(pointer.clone().sub(from).dot(dir) / (dir.lengthSq() || 1), 0, 1);
      const d = from.addScaledVector(dir, t).distanceTo(pointer);
      if (d < distance) {
        distance = d;
        closest = id;
      }
    };
    for (const [id, g] of this.studio.parts) {
      const { head, stand } = g.userData;
      if (!head || !g.visible) continue;
      const o = find(this.api.state(), id);
      if (!aimable(o)) continue;
      const extent = o.type === "camera" ? 0.59 : -dimensions(o).depth - 0.8;
      test(id, head.position, V(0, 0, extent).applyMatrix4(head.matrixWorld));
      if (stand?.visible)
        for (const rod of stand.userData.struts)
          test(id, V(0, -0.5, 0).applyMatrix4(rod.matrixWorld), V(0, 0.5, 0).applyMatrix4(rod.matrixWorld));
    }
    return closest;
  }
  pick(e, hit = this.hit(e)) {
    const id = hit?.object.userData.owner;
    return id && id !== "paper" ? id : (this.nearbyDevice(e) ?? id);
  }
  down(e) {
    if (e.button !== 0 || this.drag) return;
    const handle = e.target.closest("[data-handle]");
    const target = handle?.dataset.handle === "target";
    const moveGrip = handle?.dataset.handle === "move";
    const zoom = handle?.zoom;
    const axis = e.target.closest("[data-axis]")?.dataset.axis;
    const id = axis || handle ? this.api.id() : this.pick(e);
    const aiming = this.api.mode() === "aim";
    if (aiming && !handle && !aimable(find(this.api.state(), id))) {
      const parts = [...this.studio.parts.values()].filter((g) => g.visible && !g.userData.head);
      const hit = this.ray.intersectObjects([...parts, this.studio.floor], true)[0];
      if (hit)
        this.surfaceClick = { start: vec(e.clientX, e.clientY), pointer: e.pointerId, point: hit.point };
      return;
    }
    if (!id || (id === "paper" && !axis && !handle && this.api.id() !== "paper")) {
      if (id === "paper") this.paperClick = vec(e.clientX, e.clientY);
      return;
    }
    e.stopImmediatePropagation();
    if (id !== this.api.id() || this.api.editingRoom?.()) this.api.select(id, false);
    else if (this.api.mode() !== "move" && (moveGrip || (aiming && !target && !zoom)))
      this.api.setMode("move");
    const o = find(this.api.state(), id);
    this.root.setPointerCapture(e.pointerId);
    const p = target ? aimPoint(this.api.state(), o) : pivot(o),
      origin = this.project(p),
      start = vec(e.clientX, e.clientY);
    const moveUp = e.shiftKey;
    const rotate = !target && !zoom && (e.altKey || (MAC && e.ctrlKey) || this.api.mode() === "rotate");
    const lock = axis && axis !== "all" ? axis : moveUp ? "y" : null;
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(
      target ? this.camera.getWorldDirection(V()) : Y,
      p,
    );
    const v = this.rayAt(e).intersectPlane(plane, V());
    this.api.begin();
    this.drag = {
      pointer: e.pointerId,
      lock,
      rotate,
      origin,
      start,
      o,
      old: { ...o },
      p,
      plane,
      v,
      target,
      zoom,
    };
    this.root.classList.add("drag");
  }
  move(e) {
    if (
      this.surfaceClick?.pointer === e.pointerId &&
      this.surfaceClick.start.distanceTo(vec(e.clientX, e.clientY)) > 4
    )
      this.surfaceClick = null;
    const d = this.drag;
    if (!d && !e.buttons && e.pointerType !== "touch" && !this.hover) {
      this.hover = requestAnimationFrame(() => {
        this.hover = 0;
        if (this.drag || this.orbiting) return;
        const id = e.target === this.r.domElement && this.pick(e);
        this.root.classList.toggle(
          "over-device",
          aimable(find(this.api.state(), id)) && !(id === this.api.id() && this.api.mode() === "rotate"),
        );
      });
    }
    if (!d || d.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    const { start, lock, rotate, old, o, p, plane, v, origin } = d;
    const delta = vec(e.clientX, e.clientY).sub(start);
    if (delta.length() < 2 && !d.moved) return;
    d.moved = true;
    const snap = this.api.snap() || (MAC ? e.metaKey : e.ctrlKey);
    const round = (val, step) => (snap ? Math.round(val / step) * step : val);
    if (d.zoom) {
      // Account for the changing depth of the corner as the frame or beam widens.
      const { arm, depthRatio } = d.zoom;
      const ratio = Math.max(0.01, 1 + delta.dot(arm) / arm.lengthSq());
      const inverseScale = Math.max(0.001, 1 + (1 / ratio - 1) * depthRatio);
      if (o.type === "camera") {
        const mm = old.lens * inverseScale;
        o.lens = clamp(Math.round(round(mm, 5)), 12, 200);
        o.frame = o.lens === old.lens ? old.frame : "";
      } else {
        const angle = 2 * deg(Math.atan(Math.tan(rad(beamAngle(old) / 2)) / inverseScale));
        const width = clamp(Math.round(round(angle, 5)), 10, 100);
        o.beam = width === beamAngle(old) ? old.beam : width;
      }
    } else if (rotate) {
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
        if (!["paper", "model"].includes(o.type)) apply("tilt", -delta.y * 0.55);
      }
    } else if (lock) {
      const direction = this.project(p.clone().add(XYZ[lock])).sub(origin);
      const shift =
        direction.lengthSq() < 1 ? -delta.y * this.px(p) : delta.dot(direction) / direction.lengthSq();
      if (d.target) {
        const end = p.clone();
        end[lock] = round(p[lock] + shift, 0.25);
        aimAt(o, end);
      } else {
        manual(o, lock);
        o[lock] = round(old[lock] + shift, 0.25);
      }
    } else if (d.target) {
      const hit = this.rayAt(e).intersectPlane(plane, V());
      if (!hit || !v) return;
      const end = hit.sub(v).add(p);
      if (snap) for (const key of Object.keys(XYZ)) end[key] = round(end[key], 0.25);
      aimAt(o, end);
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
    if (this.surfaceClick?.pointer === e.pointerId) {
      const { point, start } = this.surfaceClick;
      this.surfaceClick = null;
      const o = find(this.api.state(), this.api.id());
      if (
        e.type === "pointerup" &&
        this.api.mode() === "aim" &&
        aimable(o) &&
        start.distanceTo(vec(e.clientX, e.clientY)) <= 4
      )
        this.api.edit(() => aimAt(o, point));
    }
    if (this.paperClick) {
      if (e.type === "pointerup" && this.paperClick.distanceTo(vec(e.clientX, e.clientY)) < 4)
        this.api.select("paper");
      this.paperClick = null;
    }
    if (this.drag?.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    const tap = e.type === "pointerup" && !this.drag.moved;
    const target = this.drag.target;
    this.finish(e.type === "pointercancel");
    if (tap) {
      if (target) this.api.setMode("aim");
      this.api.tools.show();
    }
  }
  finish(cancel = false) {
    this.surfaceClick = null;
    if (!this.drag) return;
    const id = this.drag.pointer;
    this.drag = null;
    if (this.root.hasPointerCapture(id)) this.root.releasePointerCapture(id);
    this.root.classList.remove("drag");
    this.api.end(cancel);
    this.dirty();
  }
}
