import * as T from "three";
import { Engine, View, PASSES } from "./engine.js";
import { at, axes, optics, clamp, modelScale } from "./setup.js";
import { illuminate } from "./light.js";

export class Photo {
  constructor(canvas, studio, progress) {
    this.studio = studio;
    this.canvas = canvas;
    this.progress = progress;
    this.engine = new Engine(canvas, studio.scene);
    this.camera = new T.PerspectiveCamera(24, 2 / 3, 0.075, 450);
    this.view = new View(this.camera);
    this.engine.views = [this.view];
    this.step = 2;
  }
  resize(width, height) {
    const w = Math.max(2, Math.round(width)),
      h = Math.max(2, Math.round(height));
    if (this.view.w === w && this.view.h === h) return;
    this.view.resize(w, h, this.engine.floatBlend);
    this.view.rect = { x: 0, y: 0, w, h };
    this.engine.renderer.setSize(w, h, false);
  }
  set(s) {
    const c = s.camera,
      { fov, aspect } = optics(c),
      cam = this.camera;
    cam.fov = fov;
    cam.aspect = aspect;
    cam.position.copy(at(c));
    cam.up.copy(axes(c).up);
    cam.lookAt(at(c).add(axes(c).forward));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.lighting = illuminate(s);
    this.headRadius = 0.62 * modelScale(s.model);
    const e = this.engine;
    e.sources = this.lighting.sources;
    e.bounces = this.lighting.bounces;
    e.setFigure(this.studio.eyes, this.studio.forward);
    e.reset();
  }
  render(batch) {
    const e = this.engine;
    e.batch = batch;
    e.frame({ env: this.lighting, headCenter: this.studio.head, headRadius: this.headRadius });
    e.show(this.view, this.lighting);
    this.progress?.(this.view.count / PASSES);
  }
  start() {
    if (this.request) return;
    let last = 0;
    const tick = (now) => {
      this.request = 0;
      if (!this.engine.busy || !this.view.w) return;
      if (last && this.view.count > 0) {
        const dt = now - last;
        this.step = clamp(this.step + (dt < 19 ? 0.35 : dt > 32 ? -1 : 0), 1, 7);
      }
      this.render(this.view.count === 0 ? 2 : Math.round(this.step));
      last = now;
      if (this.engine.busy) this.request = requestAnimationFrame(tick);
    };
    this.request = requestAnimationFrame(tick);
  }
  stop() {
    cancelAnimationFrame(this.request);
    this.request = 0;
  }
}
