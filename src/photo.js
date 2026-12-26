import * as T from "three";
import { Engine, View, PASSES } from "./engine.js";
import { at, axes, optics, clamp, modelScale, cameraFocus, apertureRadius } from "./setup.js";
import { illuminate } from "./light.js";

// Fast light sweeps and fine projected patterns need less persistence than
// the small, noisy changes from moving a reflector.
function persistence(before, after, head) {
  if (before.length !== after.length) return 2;
  let change = 0;
  for (const [i, l] of after.entries()) {
    const old = before[i];
    const travel = l.position.distanceTo(old.position) / Math.max(1, l.position.distanceTo(head));
    const turn = l.forward.distanceTo(old.forward);
    const roll = l.up.distanceTo(old.up);
    const power = l.glow.distanceTo(old.glow) / Math.max(0.001, l.glow.length(), old.glow.length());
    const motion = l.gobo
      ? 45 * (travel + turn) +
        19 * roll +
        4 * Math.abs(l.goboScale - old.goboScale) +
        Math.abs(1 / l.focus - 1 / old.focus)
      : 3 * travel + 1.4 * turn + 0.4 * roll;
    change = Math.max(change, motion, power);
  }
  return 2 / (0.095 + Math.min(1.4, change));
}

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
  set(s, preview = false) {
    this.changedAt = performance.now();
    const e = this.engine;
    // Reuse illumination for a continuous edit, but never across a change of
    // setup, subject, modifier, power switch or output destination.
    const { visible, color, ...paper } = s.paper;
    const key =
      preview &&
      JSON.stringify([
        s.preset,
        s.model,
        visible,
        color,
        s.room,
        s.gear.map((o) => [o.id, o.type, o.mod, o.grid, o.enabled, o.finish]),
      ]);
    if (preview && key === this.previewKey && this.view.w && this.lighting) {
      e.hold(this.view, this.lighting);
    } else this.view.clearPreview();
    this.previewKey = key;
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
    this.studio.emitters(this.lighting.sources);
    this.lighting.mono = c.mono;
    // Skip the lens when its blur stays under a pixel across the whole set.
    const focus = cameraFocus(s),
      radius = apertureRadius(c),
      spread = (2 * radius * this.view.h) / (2 * Math.tan(((fov / 2) * Math.PI) / 180) * focus);
    this.lighting.lens = spread > 0.8 ? { radius, focus } : null;
    this.headRadius = 0.62 * modelScale(s.model);
    // The backdrop may move under the model without a fresh start. Its shadows
    // need to catch up sooner than the light on the face.
    const shift = ["x", "y", "z"].reduce((sum, k) => sum + Math.abs(paper[k] - (this.paper ?? paper)[k]), 0);
    this.paper = paper;
    this.view.persistence = persistence(e.sources, this.lighting.sources, this.studio.head);
    this.view.shift = shift;
    e.sources = this.lighting.sources;
    e.reset();
  }
  render(batch) {
    const e = this.engine;
    // The landing page renders two portraits with shared shader uniforms.
    e.setFigure(this.studio.eyes, this.studio.forward);
    e.batch = batch;
    e.frame({
      env: this.lighting,
      headCenter: this.studio.head,
      headRadius: this.headRadius,
      sampleOffset: this.view.offset,
    });
    e.show(this.view, this.lighting, !!this.previewKey);
    this.progress?.(this.view.count / PASSES, this.view.history && performance.now() - this.changedAt < 140);
  }
  // Redraw the finished samples, for a change in how they are displayed.
  repaint() {
    if (this.lighting && this.view.count) this.engine.show(this.view, this.lighting, !!this.previewKey);
  }
  // Read the photograph itself, without an exposure overlay.
  clean(read) {
    const { overlay } = this.view;
    if (!overlay) return read();
    this.view.overlay = 0;
    this.repaint();
    try {
      return read();
    } finally {
      this.view.overlay = overlay;
      this.repaint();
    }
  }
  start() {
    // A resized canvas is blank. Fill it before the browser paints.
    if (this.lighting && this.view.w && !this.view.count && this.drawn !== this.view.g) {
      this.drawn = this.view.g;
      this.render(2);
    }
    if (this.request) return;
    let last = 0,
      slow = 0;
    const tick = (now) => {
      this.request = 0;
      if (!this.engine.busy || !this.view.w) return;
      if (last && this.view.count > 0) {
        const dt = now - last;
        this.step = clamp(this.step + (dt < 19 ? 0.35 : dt > 32 ? -1 : 0), 1, 7);
        // At the smallest batch the only thing left to give up is resolution.
        slow = this.step === 1 && dt > 45 && dt < 1000 ? slow + 1 : 0;
        if (slow === 10) {
          slow = 0;
          this.onslow?.();
          if (!this.view.count) return this.start();
        }
      }
      // Keep the work per frame steady between pointer events. Larger batches
      // can refine the final position after the input pauses.
      const moving = this.view.history && now - this.changedAt < 55;
      const first = this.view.history ? 2 : clamp(Math.floor(10 / (1 + this.engine.sources.length)), 2, 6);
      this.render(this.view.count === 0 ? first : Math.min(moving ? 2 : 7, Math.round(this.step)));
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
