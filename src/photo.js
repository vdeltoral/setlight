import * as T from "three";
import { Engine, View, PASSES } from "./engine.js";
import { at, axes, optics, clamp, modelScale, cameraFocus, apertureRadius } from "./setup.js";
import { illuminate } from "./light.js";

// How many passes of bounced light a glide frame may hold on to. A fast sweep
// needs a shorter memory than the small changes from moving a reflector.
function persistence(before, after, head) {
  if (before.length !== after.length) return 4;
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
  return 6 / (0.095 + Math.min(1.4, change));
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
    this.effort = 0.8;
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
    this.pending = true;
    const e = this.engine;
    // Reuse illumination for a continuous edit, but never across a change of
    // setup, subject, modifier, power switch or output destination.
    const { visible, color, ...paper } = s.paper;
    const { x, y, z, ...subject } = s.model;
    const c = s.camera;
    // The weather changes as smoothly as the power of a light.
    const { time, clouds, daylight, ...room } = s.room || {};
    const key =
      preview &&
      JSON.stringify([
        s.preset,
        subject,
        visible,
        color,
        s.room && room,
        !daylight,
        s.gear.map((o) => [o.id, o.type, o.mod, o.grid, o.enabled, o.finish]),
      ]);
    const lens = JSON.stringify([c.sensor, c.landscape, c.lens, c.focus, c.f, c.shutter, c.iso, c.ev, c.wb]);
    if (preview && key === this.previewKey && this.view.w && this.lighting) {
      // Position changes can be reprojected. Changes to the optics cannot.
      if (lens !== this.lensKey) this.view.keep = 0;
      else e.hold(this.view, this.lighting);
    } else {
      this.view.clearPreview();
    }
    this.lensKey = lens;
    this.view.primed = 0;
    this.previewKey = key;
    const { fov, aspect } = optics(c),
      cam = this.camera;
    cam.fov = fov;
    cam.aspect = aspect;
    cam.position.copy(at(c));
    cam.up.copy(axes(c).up);
    cam.lookAt(at(c).add(axes(c).forward));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // Moving the camera leaves the paths between lights and surfaces intact.
    const lightKey = preview && JSON.stringify([key, x, y, z, paper, s.gear, s.room, lens]);
    if (!preview || lightKey !== this.lightKey || this.lastCamera !== c) this.lighting = illuminate(s);
    this.lightKey = lightKey;
    this.lastCamera = c;
    this.studio.emitters(this.lighting.sources);
    this.lighting.mono = c.mono;
    // Skip the lens when its blur stays under a pixel across the whole set.
    const focus = cameraFocus(s),
      radius = apertureRadius(c),
      spread = (2 * radius * this.view.h) / (2 * Math.tan(((fov / 2) * Math.PI) / 180) * focus);
    this.lighting.lens = spread > 0.8 ? { radius, focus, spread } : null;
    this.headRadius = 0.62 * modelScale(s.model);
    // The backdrop may move under the model without a fresh start. Its shadows
    // need to catch up sooner than the light on the face.
    const shift = ["x", "y", "z"].reduce((sum, k) => sum + Math.abs(paper[k] - (this.paper ?? paper)[k]), 0);
    this.paper = paper;
    this.view.reach = persistence(e.sources, this.lighting.sources, this.studio.head);
    this.view.shift = shift;
    e.sources = this.lighting.sources;
    e.reset();
  }
  options() {
    // The landing page renders two portraits with shared shader uniforms.
    this.engine.setFigure(this.studio);
    return {
      env: this.lighting,
      headCenter: this.studio.head,
      headRadius: this.headRadius,
      sampleOffset: this.view.offset,
    };
  }
  render(batch) {
    this.engine.batch = batch;
    this.engine.frame(this.options());
    this.show();
  }
  // Draw the current moment of an edit.
  glide(elapsed = 16) {
    const { view, engine } = this;
    view.keep *= Math.exp(-elapsed / 110);
    if (view.keep < 0.005) view.keep = 0;
    // Only bounced light is averaged over time. Varying the direct samples
    // with frame rate moves the shadows, especially with a close softbox.
    const lights = Math.max(1, engine.sources.length);
    engine.glideFrame(view, this.options(), {
      bounces: view.gathered ? clamp(Math.round((this.effort * 3) / lights), 1, 3) : 6,
    });
    this.show(true);
  }
  show(moving = false) {
    this.engine.show(this.view, this.lighting);
    this.progress?.(this.view.count / PASSES, moving);
  }
  // Redraw the finished samples, for a change in how they are displayed.
  repaint() {
    if (this.lighting && (this.view.count || this.view.lit)) this.engine.show(this.view, this.lighting);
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
    // The editor already coalesces input on animation frames. Present that
    // position now, even if a slow frame took longer than the pause threshold.
    if (this.lighting && this.view.w && !this.view.count && (this.pending || !this.view.lit)) {
      this.pending = false;
      if (this.previewKey) {
        const now = performance.now(),
          elapsed = now - this.changedAt;
        this.changedAt = now;
        this.glide(elapsed < 70 ? elapsed : 16);
      } else this.render(2);
    }
    if (this.request) return;
    let last = 0,
      slow = 0;
    const tick = (now) => {
      this.request = 0;
      const { view, engine } = this;
      if (!view.w || !this.lighting) return;
      const dt = last ? now - last : 16;
      if (engine.busy) {
        // Finish the photograph once the input pauses.
        const moving = this.previewKey && (this.dragging?.() || now - this.changedAt < 70);
        if (last && dt < 1000) {
          this.step = clamp(this.step + (dt < 19 ? 0.35 : dt > 32 ? -1 : 0), 1, 7);
          this.effort = clamp(this.effort + (dt < 19 ? 0.05 : dt > 32 ? -0.15 : 0), 0.25, 1);
          // At the least effort the only thing left to give up is resolution.
          slow = (moving ? this.effort === 0.25 : this.step === 1) && dt > 45 ? slow + 1 : 0;
          if (slow === 10) {
            slow = 0;
            this.onslow?.();
            if (!view.count) return this.start();
          }
        }
        if (!moving) {
          view.keep *= Math.exp(-dt / 110);
          this.render(Math.round(this.step));
        }
      } else if (this.previewKey && view.primed < PASSES) this.prime();
      else return;
      last = now;
      this.request = requestAnimationFrame(tick);
    };
    this.request = requestAnimationFrame(tick);
  }
  // The photograph is finished. Bring the glide frame behind it up to the same
  // quality, so that the next edit starts from a match.
  prime() {
    const { view } = this;
    view.reach = PASSES / 2;
    view.shift = 0;
    // Draw it every time. An edit may come at any moment, and the difference is
    // measured from the last frame drawn. The direct light stays the same.
    this.engine.glideFrame(view, this.options(), {
      bounces: 8,
      relight: !view.primed,
    });
    view.primed += 8;
  }
  stop() {
    cancelAnimationFrame(this.request);
    this.request = 0;
  }
}
