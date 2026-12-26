import { chromium } from "playwright-core";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Each section starts from a fresh browser. With no argument, run them all, a
// few at a time. Motion is timed, so it runs once the others have finished.
const names = [
  "exposure",
  "lighting",
  "aim",
  "studio",
  "scene",
  "files",
  "capture",
  "links",
  "layout",
  "landing",
  "rooms",
  "motion",
];
const section = process.argv[2];
if (!section) {
  const run = (name) =>
    new Promise((done) => {
      const child = spawn(process.execPath, [import.meta.filename, name], { stdio: "inherit" });
      child.on("exit", (code) => done(code ? name : null));
    });
  const queue = names.slice(0, -1),
    failed = [];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (queue.length) failed.push(await run(queue.shift()));
    }),
  );
  failed.push(await run("motion"));
  const bad = failed.filter(Boolean);
  if (bad.length) console.error("Failed: " + bad.join(", "));
  process.exit(bad.length ? 1 : 0);
}
assert.ok(names.includes(section), "Unknown section " + section);

const browser = await chromium.launch({ channel: "chrome", headless: true });
const server = createServer((req, res) => {
  if (req.url !== "/") {
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(readFileSync("index.html"));
});
const errors = [];
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 400));
});
page.setDefaultTimeout(9000);
const el = (q) => page.locator(q);
const click = (q) => el(q).click();
const role = (r, n) => page.getByRole(r, { name: n, exact: true });
const btn = (n) => role("button", n).click();
const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("setlight.document.1")));
const stable = async () => {
  await page.evaluate(
    () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  );
  await page.waitForFunction(
    () => document.querySelector("#progress").getAttribute("aria-valuenow") === "100",
  );
};
const number = async (name, value) => {
  const field = role("spinbutton", name);
  await field.fill(String(value));
  await field.press("Enter");
};
const add = async (name) => {
  await btn("Add equipment");
  await role("menuitem", name).click();
};
const choose = async (title, name) => {
  await click('button.picker[aria-label^="' + title + ',"]');
  await role("option", name).click();
};
const select = async (id) => click('button[data-id="' + id + '"]');
const press = (keys) => page.keyboard.press(keys);
const pixels = async () => {
  await stable();
  return page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 96;
    const ctx = c.getContext("2d");
    ctx.drawImage(document.querySelector("#photo"), 0, 0, c.width, c.height);
    const colors = ctx.getImageData(0, 0, c.width, c.height).data;
    return [0, 1, 2].map((c) => colors.filter((_, i) => i % 4 === c).reduce((a, b) => a + b) / 6144);
  });
};
async function positions() {
  return page.evaluate(() =>
    ["#scenebar", "#selection", "#bar", "#setbar", "#tabs"].map(
      (q) => document.querySelector(q).getBoundingClientRect().top,
    ),
  );
}
async function drag(selector, dx, dy, modifier) {
  await redraw();
  const r = await el(selector).boundingBox();
  const a = r.x + r.width / 2,
    b = r.y + r.height / 2;
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(a, b);
  await page.mouse.down();
  await page.mouse.move(a + dx, b + dy, { steps: 6 });
  await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
}
async function redraw() {
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      ),
  );
}
// Check the penumbra under the chin on every presented frame, including
// the transition from a converged image to a moving object and back.
async function steady(name, knob, dx, dy) {
  const probe = await page.evaluateHandle(() => {
    const photo = document.querySelector("#photo");
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 29;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let previous,
      request,
      peak = 0,
      frames = 0;
    const sample = () => {
      ctx.drawImage(
        photo,
        (photo.width * 78) / 180,
        (photo.height * 122) / 270,
        (photo.width * 24) / 180,
        (photo.height * 29) / 270,
        0,
        0,
        24,
        29,
      );
      const data = ctx.getImageData(0, 0, 24, 29).data;
      const luminance = (img, i) => 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2];
      if (previous) {
        let delta = 0;
        for (let i = 0; i < data.length; i += 4)
          delta += Math.abs(luminance(data, i) - luminance(previous, i));
        peak = Math.max(peak, delta / (24 * 29));
        if (delta > 0) frames++;
      }
      previous = data;
      request = requestAnimationFrame(sample);
    };
    sample();
    return () => {
      cancelAnimationFrame(request);
      return { peak, frames };
    };
  });
  await drag(knob, dx, dy);
  await stable();
  const { peak, frames } = await probe.evaluate((f) => f());
  await probe.dispose();
  assert.ok(frames >= 3, "The live preview must respond during the drag");
  assert.ok(peak < 12, name + " flashed by " + peak + " levels under the chin");
  return peak;
}
// Drag a light slowly and follow the outlines of the model. A light moves
// nothing in the picture, so each outline pixel must change evenly from frame to
// frame. Compare each frame with the middle of the ones before and after it.
async function outline(name, knob, dx, dy) {
  await redraw();
  const probe = await page.evaluateHandle(() => {
    const photo = document.querySelector("#photo"),
      w = photo.width,
      h = photo.height,
      canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }),
      frames = [];
    let request;
    const sample = () => {
      ctx.drawImage(photo, 0, 0);
      const data = ctx.getImageData(0, 0, w, h).data,
        grey = new Uint8Array(w * h);
      for (let i = 0; i < grey.length; i++)
        grey[i] = 0.2126 * data[4 * i] + 0.7152 * data[4 * i + 1] + 0.0722 * data[4 * i + 2];
      if (!frames.length || grey.some((v, i) => v !== frames.at(-1)[i])) frames.push(grey);
      request = requestAnimationFrame(sample);
    };
    sample();
    return () => {
      cancelAnimationFrame(request);
      const first = frames[0],
        edge = [];
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (Math.hypot(first[i + 1] - first[i - 1], first[i + w] - first[i - w]) > 40) edge.push(i);
        }
      let worst = 0;
      for (let t = 1; t < frames.length - 1; t++) {
        const [a, b, c] = frames.slice(t - 1, t + 2);
        const sum = edge.reduce((n, i) => n + Math.abs(b[i] - (a[i] + c[i]) / 2), 0);
        worst = Math.max(worst, sum / edge.length);
      }
      return { worst, frames: frames.length, edge: edge.length };
    };
  });
  const box = await el(knob).boundingBox(),
    x = box.x + box.width / 2,
    y = box.y + box.height / 2,
    steps = 16;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) {
    await page.mouse.move(x + (dx * k) / steps, y + (dy * k) / steps);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await page.mouse.up();
  const { worst, frames, edge } = await probe.evaluate((f) => f());
  await probe.dispose();
  assert.ok(frames >= 6, name + " showed only " + frames + " frames");
  assert.ok(edge > 500, "The outlines must be in the picture");
  assert.ok(worst < 4, name + " made the outlines jump by " + worst.toFixed(1) + " levels");
  return worst;
}
async function lightingMotion() {
  // Holding the camera still mid-drag must not switch back to the photograph.
  await select("camera");
  await stable();
  const grip = await el("#room .hub").boundingBox();
  const x = grip.x + grip.width / 2,
    y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 2);
  await redraw();
  const progress = () => el("#progress").getAttribute("aria-valuenow");
  assert.equal(await progress(), "0");
  await page.waitForTimeout(180);
  assert.equal(await progress(), "0");
  await page.mouse.move(x + 22, y + 4);
  await page.mouse.up();
  await stable();
  await click("[data-key=clamshell]");
  await select("disc");
  await stable();
  await steady("Reflector motion", "#room .knob.x", 14, 0);
  assert.ok((await read()).gear[1].x > 0);
  await select("key");
  const before = (await read()).gear[0];
  const worst = await outline("Light motion", "#room .knob.x", 24, 0);
  assert.notEqual((await read()).gear[0].x, before.x);
  console.log("Largest outline step while a light moves: " + worst.toFixed(2) + " levels");
  await stable();
  // Moving the backdrop must not flash the face back to its first few samples.
  await select("paper");
  const { z } = (await read()).paper;
  await steady("Backdrop motion", "#room .knob.z", -30, 12);
  assert.notEqual((await read()).paper.z, z);
  await btn("Turn off Key light");
  assert.deepEqual(await pixels(), [0, 0, 0]);
  console.log("Continuous reflector motion, shadow stability and clearing previous light passed");
}
async function aimControls() {
  const position = ({ x, y, z }) => [x, y, z];
  const center = async (q) => {
    await redraw();
    const box = await el(q).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const onTarget = async (q, type, dx, dy) => {
    const a = await center(q);
    const get = (s) => (type === "camera" ? s.camera : s.gear[0]);
    const old = get(await read());
    await drag(q, dx, dy);
    const b = await center(q);
    const actual = get(await read());
    assert.deepEqual(position(actual), position(old));
    assert.equal(actual.track, false);
    assert.ok(actual.aim);
    assert.ok(Math.hypot(b.x - a.x - dx, b.y - a.y - dy) < 1, type + " target must stay under the pointer");
    assert.notEqual(actual.tilt, old.tilt);
    await press("Meta+z");
    assert.deepEqual(get(await read()), old);
    await press("Meta+Shift+z");
    assert.deepEqual(get(await read()), actual);
    return actual;
  };
  await click("[data-key=split]");
  await redraw();
  assert.match(await el("#photofoot .distance").textContent(), /to face/);
  assert.match(await el("[data-id=model] .meta").textContent(), /5′ 10″/);
  const light = await onTarget("#room .target.light", "key", 30, 54);
  await btn("Aim");
  assert.equal(await role("button", "Aim at face").getAttribute("aria-pressed"), "false");
  await drag("#room .knob.y", 0, -32);
  const next = (await read()).gear[0];
  assert.ok(next.aim.y > light.aim.y);
  assert.equal(next.aim.x, light.aim.x);
  assert.equal(next.aim.z, light.aim.z);
  await btn("Move");
  // A moved light keeps its direction, or its target when that is ticked.
  await drag("#room .knob.y", 0, -32);
  const raised = (await read()).gear[0];
  assert.ok(raised.y > next.y);
  assert.deepEqual([raised.yaw, raised.tilt, raised.aim], [next.yaw, next.tilt, null]);
  await press("Meta+z");
  await btn("Stay on target when moved");
  await drag("#room .knob.y", 0, -32);
  const followed = (await read()).gear[0];
  assert.deepEqual(followed.aim, next.aim);
  assert.ok(followed.tilt < next.tilt);
  await btn("Aim at face");
  assert.equal((await read()).gear[0].aim, null);
  await drag("#room .knob.y", 0, -32);
  assert.equal((await read()).gear[0].track, true);
  await btn("Stay on target when moved");
  await select("camera");
  await press("3");
  const c = await onTarget("#room .target.camera", "camera", -18, 23);
  assert.equal(c.frame, "");
  const box = await center(".zoom-handle >> nth=0");
  const pivot = await center(".target");
  await drag(".zoom-handle >> nth=0", (box.x - pivot.x) * 0.6, (box.y - pivot.y) * 0.6);
  const zoom = (await read()).camera;
  assert.ok(zoom.lens < 70 && zoom.lens > 40, "Zoom out from 85 mm");
  assert.deepEqual(position(zoom), position(c));
  assert.deepEqual(zoom.aim, c.aim);
  await press("=");
  assert.equal((await read()).camera.lens, zoom.lens + 1);
  await press("d");
  await number("Y target", 2.25);
  assert.equal((await read()).camera.aim.y, 2.25);
  await press("Shift+ArrowUp");
  assert.ok((await read()).camera.aim.y > 2.25);
  const prior = (await read()).camera;
  const t = await center(".target");
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x + 36, t.y - 25);
  await press("Escape");
  await page.mouse.up();
  await press("ArrowRight");
  await press("Meta+z");
  assert.deepEqual((await read()).camera, prior);
  await press("2");
  await redraw();
  const room = await el("#room").boundingBox();
  await page.mouse.click(room.x + room.width * 0.22, room.y + room.height * 0.72);
  assert.ok((await read()).camera.aim.y < 0.01);
  await press("g");
  await btn("Track model");
  assert.equal((await read()).camera.aim, null);
  await click("[data-key=window]");
  await redraw();
  assert.ok(await role("slider", "Studio beam").isVisible());
  const grip = ".zoom-handle.light >> nth=0";
  const edge = await center(grip);
  const spot = await center(".target.light");
  const original = (await read()).gear[0];
  await drag(grip, (spot.x - edge.x) * 0.42, (spot.y - edge.y) * 0.42);
  const changed = (await read()).gear[0];
  assert.ok(changed.beam >= 10 && changed.beam < 50);
  assert.deepEqual(position(changed), position(original));
  assert.equal(changed.yaw, original.yaw);
  assert.equal(changed.tilt, original.tilt);
  await press("Meta+z");
  assert.deepEqual((await read()).gear[0], original);
  await click("[data-key=soft]");
  await select("model");
  assert.equal(await role("spinbutton", "Standing height").inputValue(), "70");
  await number("Standing height", 74);
  assert.equal((await read()).model.height, 74 / 12);
  await choose("Pose", "On the floor");
  assert.equal((await read()).model.height, 74 / 12);
  await btn("Reset preset");
  console.log("Aim, target tracking, camera and light zoom, cancel, shortcuts and standing height passed");
}
async function studioInteractions() {
  const menuItem = (n) => role("menuitem", n).click();
  const right = async (selector) => {
    await el(selector).click({ button: "right" });
    await el(".context-menu").waitFor();
  };
  await click("[data-key=split]");
  await click("[data-key=soft]");
  await redraw();
  const inMove = async () => assert.equal(await role("button", "Move").getAttribute("aria-pressed"), "true");
  const dials = async (...names) => {
    await redraw();
    assert.deepEqual(await el(".rotation .dial-cell:visible .dial-name").allTextContents(), names);
  };
  await dials("Pan", "Tilt", "Roll");
  await click("#room .target.light");
  await el("#room .target.light").waitFor();
  await dials("Pan", "Tilt", "Roll");
  // The space below the key used to select and drag its stand.
  const initial = (await read()).gear[0];
  await page.mouse.move(114, 410);
  await redraw();
  assert.notEqual(await el("#room canvas").evaluate((n) => getComputedStyle(n).cursor), "move");
  await page.mouse.move(159, 323);
  await page.mouse.down();
  await page.mouse.move(186, 335, { steps: 4 });
  await page.mouse.up();
  await inMove();
  assert.notEqual((await read()).gear[0].x, initial.x);
  assert.equal((await read()).gear[0].track, false);
  assert.equal((await read()).gear[0].yaw, initial.yaw);
  await press("Meta+z");
  assert.deepEqual((await read()).gear[0], initial);
  await click("#room .target.light");
  await select("key");
  await inMove();
  await click("#room .hub");
  await btn("Rotate selection");
  await el("#room .ring").first().waitFor();
  await btn("Aim selection");
  await el("#room .knob.y").waitFor();
  assert.ok(await el(".target-coordinates").isVisible());
  await number("Y target", 3.55);
  await redraw();
  assert.match(await el(".target-coordinates").textContent(), /Y3.55/);
  await btn("Switch units");
  await redraw();
  assert.match(await el(".target-coordinates").textContent(), /Y1.08/);
  await btn("Switch units");
  const old = (await read()).gear[0];
  await drag("#room .hub", 36, 14);
  await inMove();
  const moved = (await read()).gear[0];
  assert.notEqual(moved.x, old.x);
  assert.deepEqual([moved.aim, moved.yaw, moved.tilt], [null, old.yaw, old.tilt]);
  await press("Meta+z");
  await click("#room .target.light");
  await press("Escape");
  await inMove();
  await drag("[data-control=yaw] .dial", 30, 0);
  const newer = (await read()).gear[0];
  assert.notEqual(newer.yaw, old.yaw);
  assert.equal(newer.aim, null);
  await press("Meta+z");
  assert.deepEqual((await read()).gear[0], old);
  await role("slider", "Studio tilt").press("ArrowDown");
  assert.ok((await read()).gear[0].tilt < old.tilt);
  await press("Meta+z");
  await role("slider", "Studio roll").press("ArrowRight");
  assert.equal((await read()).gear[0].roll, 1);
  assert.deepEqual((await read()).gear[0].aim, old.aim);
  await right("#room .hub");
  await menuItem("Duplicate");
  assert.equal((await read()).gear.length, 3);
  await right("#list .object[aria-pressed=true]");
  await menuItem("Remove");
  assert.equal((await read()).gear.length, 2);
  await select("camera");
  await dials("Pan", "Tilt", "Roll", "Zoom");
  const camera = (await read()).camera;
  await role("slider", "Studio zoom").press("ArrowRight");
  assert.equal((await read()).camera.lens, camera.lens + 1);
  assert.equal((await read()).camera.frame, "");
  await press("Meta+z");
  await btn("Studio view");
  await menuItem("Front");
  await click("#room .target.camera");
  await redraw();
  const xTarget = (await read()).camera.aim?.x;
  await drag("#room .knob.x", 26, 0);
  const aimed = (await read()).camera;
  assert.notEqual(aimed.aim?.x, xTarget);
  assert.equal(aimed.x, camera.x);
  await click("#room .hub");
  await inMove();
  await press("Meta+z");
  await press("1");
  await select("camera");
  await btn("Object actions");
  await menuItem("Full body");
  assert.equal((await read()).camera.frame, "full");
  await right("#photo");
  await menuItem("Show grid");
  assert.ok(await el("#thirds").isVisible());
  await press("t");
  await el("[data-id=model]").focus();
  await press("Shift+F10");
  await menuItem("On a stool");
  assert.equal((await read()).model.pose, "stool");
  await right("[data-key=window]");
  await menuItem("Load Window blinds");
  await select("key");
  const focused = await pixels();
  assert.equal(await role("button", "Autofocus").getAttribute("aria-pressed"), "true");
  await drag(".snoot .dial", -23, 0);
  assert.ok((await read()).gear[0].focus > 0);
  await number("Focus distance", 1.75);
  assert.equal((await read()).gear[0].focus, 1.75);
  const soft = await pixels();
  assert.ok(soft.some((v, i) => Math.abs(v - focused[i]) > 1));
  await btn("Autofocus");
  assert.equal((await read()).gear[0].focus, 0);
  await right(".snoot .dial");
  await menuItem("Lock focus");
  assert.ok((await read()).gear[0].focus > 6);
  await press("2");
  await redraw();
  const room = await el("#room").boundingBox();
  const x = room.x + room.width * 0.18,
    y = room.y + room.height * 0.72;
  await page.mouse.click(x, y, { button: "right" });
  await menuItem("Add snoot here");
  assert.equal((await read()).gear.at(-1).mod, "spot");
  await page.mouse.move(x + 16, y + 32);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(x + 60, y + 44, { steps: 5 });
  await page.mouse.up({ button: "right" });
  await redraw();
  assert.equal(await el(".context-menu").count(), 0);
  await right("#scenebar h2");
  await menuItem("Reflector");
  assert.equal((await read()).gear.at(-1).type, "bounce");
  await click("[data-key=soft]");
  await redraw();
  console.log(
    "Moving after aim, floating lights, direct dials, snoot focus, context menus and right-drag passed",
  );
}
async function output(name, selector) {
  const event = page.waitForEvent("download", { timeout: 60000 });
  await btn("Export");
  await page.locator(".popup button").filter({ hasText: selector }).click();
  const dest = resolve("tests/.cache/" + name);
  await (await event).saveAs(dest);
  return readFileSync(dest);
}
async function shotPixels() {
  return page.evaluate(async () => {
    const img = document.querySelector("#shots .shot:last-child img");
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    return data.reduce((a, b) => a + b) / data.length;
  });
}
// Accumulation order can affect rounding.
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.1, a + " differs from " + b));
async function capture() {
  // Shots keep the setup, survive a reload, compare and can be restored.
  await number("Output", 30);
  await press("n");
  await el("#shots .shot").waitFor();
  assert.ok((await shotPixels()) > 64);
  await btn("Reset preset");
  await btn("Save shot");
  await el("#shots .shot >> nth=1").waitFor();
  await page.reload();
  await el("body.ready").waitFor();
  await btn("Shots 2");
  await btn("Shot 1");
  assert.equal((await read()).gear[0].power, 30);
  await press("Meta+z");
  assert.equal((await read()).gear[0].power, 85);
  await btn("Actions for Shot 1");
  await role("menuitem", "Compare").click();
  await el("#wipe").waitFor();
  await btn("Compare");
  await btn("Actions for Shot 1");
  await role("menuitem", "Rename").click();
  await el("#dialog input").fill("Low key");
  await press("Enter");
  await role("button", "Low key").waitFor();
  await btn("Actions for Low key");
  await role("menuitem", "Delete").click();
  assert.equal(await el("#shots .shot").count(), 1);
  await click("#toast button");
  assert.equal(await el("#shots .shot").count(), 2);
  // Solo leaves one light on and never changes the setup.
  await stable();
  const all = await pixels();
  const saved = await read();
  await press("s");
  const solo = await pixels();
  assert.ok(solo[0] < all[0] - 0.3, "Solo must remove the other light");
  assert.deepEqual(await read(), saved);
  await press("s");
  near(await pixels(), all);
  // Mirroring twice returns the original.
  await press("m");
  assert.equal((await read()).gear[0].x, -saved.gear[0].x);
  await press("m");
  const back = await read();
  assert.ok(Math.abs(back.gear[0].yaw - saved.gear[0].yaw) < 1e-9);
  assert.equal(back.model.yaw, saved.model.yaw);
  // Overlays recolor the view and leave the histogram and captures alone.
  const plain = await pixels();
  await press("e");
  assert.ok(await el("#legend").isVisible());
  assert.notDeepEqual(await pixels(), plain);
  await press("e");
  await press("e");
  assert.ok(await el("#legend").isHidden());
  near(await pixels(), plain);
  // Aperture changes the blur, focus follows the eyes until it is set by hand.
  await select("camera");
  await btn("Black and white");
  const gray = await pixels();
  assert.ok(Math.max(...gray) - Math.min(...gray) < 1);
  await btn("Black and white");
  await number("Exposure", -3);
  await btn("Auto exposure");
  assert.ok(Math.abs((await read()).camera.ev) < 0.6);
  assert.equal((await read()).camera.focus, 0);
  await number("Focus distance", 2);
  assert.equal((await read()).camera.focus, 2);
  await btn("Focus on eyes");
  assert.equal((await read()).camera.focus, 0);
  // Drag a label, and double-click a slider for its default.
  await select("key");
  await drag("#fields .slide:has([aria-label=Output]) .scrub", -40, 0);
  assert.ok((await read()).gear[0].power < 80);
  await el("#fields input[type=range][aria-label=Size]").dblclick({ position: { x: 5, y: 9 } });
  assert.equal((await read()).gear[0].size, 100);
  console.log("Shots, solo, mirror, overlays, focus, auto exposure and label dragging passed");
}
async function links() {
  await btn("Export");
  await role("menuitem", "Copy link").click();
  await el("#toast:not([hidden]),#dialog[open] input").waitFor();
  const shared = await page.evaluate(
    async () =>
      document.querySelector("#dialog[open] input")?.value ?? (await navigator.clipboard.readText()),
  );
  const destination = new URL(shared);
  assert.equal(destination.protocol, "https:");
  assert.equal(destination.pathname, "/studio/");
  assert.match(destination.hash, /^#s=[\w-]+$/);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const home = "http://127.0.0.1:" + server.address().port + "/";
  await page.goto(home);
  await el("body.ready").waitFor();
  await number("Output", 42);
  await btn("Export");
  await role("menuitem", "Copy link").click();
  await el("#toast").waitFor();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /#s=[\w-]+$/);
  const mine = await read();
  await btn("Reset preset");
  const own = await read();
  await page.goto("about:blank");
  await page.goto(link);
  await el("body.ready").waitFor();
  await page.waitForFunction(() => location.hash === "");
  assert.equal(await role("spinbutton", "Output").inputValue(), "42");
  assert.deepEqual(await read(), own, "Opening a link must not replace the saved setup");
  await number("Size", 90);
  assert.equal((await read()).gear[0].power, 42);
  assert.equal(mine.gear[0].power, 42);
  await page.goto("about:blank");
  await page.goto(home + "#preset=window");
  await el('[data-key=window][aria-pressed="true"]').waitFor();
  await page.goto("about:blank");
  await page.goto(home + "#s=AAAA");
  await el("#dialog[open]").waitFor();
  await btn("Close");
  // Lose the graphics context and recover without a reload.
  await stable();
  for (const q of ["#photo", "#room canvas"])
    await page.evaluate(async (q) => {
      const lose = document.querySelector(q).getContext("webgl2").getExtension("WEBGL_lose_context");
      lose.loseContext();
      await new Promise((ok) => setTimeout(ok, 120));
      lose.restoreContext();
      await new Promise((ok) => setTimeout(ok, 200));
    }, q);
  assert.ok((await pixels())[0] > 20);
  errors.splice(0, errors.length, ...errors.filter((e) => !/context/i.test(e)));
  console.log("Shared links, preset links, invalid links and graphics recovery passed");
}
const sections = {
  async landing() {
    await page.route("http://setlight.test/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ path: "dist" + (path.endsWith("/") ? path + "index.html" : path) });
    });
    await page.goto("http://setlight.test/");
    const ready = () => el('.live #portrait[aria-busy="false"]').waitFor();
    await ready();
    assert.equal(await el("#gallery a").count(), 14);
    const github = role("link", "Check out on GitHub");
    assert.equal(await github.getAttribute("href"), "https://github.com/vdeltoral/setlight");
    assert.equal(await el(".actions .primary").getAttribute("href"), "/studio/");
    assert.equal(await el('a[href="/studio/"] svg').count(), 0);
    const download = page.waitForEvent("download");
    await click(".end-copy a[download]");
    assert.equal((await download).suggestedFilename(), "Setlight.html");
    assert.equal(await el('[data-space="loft"] span').first().textContent(), "Airy Studio");
    assert.equal(await el('[data-space="loft"] span').last().textContent(), "30 × 40 × 10.67 ft");
    await click('[data-space="home"]');
    assert.equal(await el(".space-view").getAttribute("href"), "/studio/#room=home");
    assert.equal(await el("#models button").count(), 0);
    const portraits = ["curls-black", "short-white", "bob-black"];
    assert.equal(await el("#models a").count(), portraits.length);
    for (const [i, key] of portraits.entries()) {
      const card = el("#models a").nth(i);
      assert.equal(await card.getAttribute("href"), "/studio/#model=" + key);
      assert.equal(await card.locator("img").getAttribute("src"), "/img/model-" + key + ".webp");
    }
    const initial = await el("#open-setup").getAttribute("href");
    assert.match(initial, /^\/studio\/#s=/);
    await btn("Top");
    await btn("Composition grid");
    assert.ok(await el("#portrait svg").isVisible());
    await btn("Perspective");
    await drag("#portrait", 48, 0);
    assert.ok(Number(await el("#angle").inputValue()) > -82);
    await click("[data-light=rim]");
    await el("#power").press("ArrowRight");
    assert.equal(await el("#power").inputValue(), "66");
    await btn("Rim light power");
    assert.equal(await el("[data-light=rim] span").textContent(), "Off");
    await btn("Reset lighting");
    await el(".invite").waitFor();
    assert.equal(await el("#angle").inputValue(), "-82");
    assert.equal(await el("#power").inputValue(), "85");

    for (const width of [1280, 980, 768, 390, 375, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await redraw();
      assert.ok(await github.locator("svg").isVisible(), "GitHub logo at " + width);
      assert.equal((await github.boundingBox()).y, (await el(".actions .primary").boundingBox()).y);
      const overflow = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html, .actions, .preview, .preview button, .inspector, .sliders, .open, .invite, .top .wrap",
          ),
        ]
          .filter((n) => n.scrollWidth > n.clientWidth + 1)
          .map((n) => n.outerHTML.slice(0, 80)),
      );
      assert.deepEqual(overflow, [], width + "px");
      // The invitation covers none of the controls.
      const covered = await page.evaluate(() => {
        const a = document.querySelector(".invite").getBoundingClientRect();
        return [...document.querySelectorAll(".preview :is(button, input, output, a)")]
          .filter((n) => {
            const b = n.getBoundingClientRect();
            return b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
          })
          .map((n) => n.outerHTML.slice(0, 80));
      });
      assert.deepEqual(covered, [], width + "px");
    }
    await btn("Menu");
    await press("Escape");
    assert.ok(await el("#nav").isHidden());
    await btn("Menu");
    await click("#nav a[href='#presets']");
    await btn("Next presets");
    await el('button[aria-label="Previous presets"]:enabled').waitFor();
    await btn("Previous presets");
    // The other picture is ready before the switch, which never leaves a gap.
    await el("[data-lens]").scrollIntoViewIfNeeded();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("[data-lens] img")].every((img) => img.complete && img.naturalWidth),
    );
    await btn("f/16");
    await el("[data-lens] img:last-child").waitFor();
    assert.equal(await el("[data-lens] img:visible").count(), 1);
    await el("[data-wipe] input").press("End");
    assert.equal(await el("[data-wipe]").evaluate((n) => n.style.getPropertyValue("--at")), "100%");
    await el("#light").scrollIntoViewIfNeeded();
    const flat = role("checkbox", "Black V-flat on camera right");
    await flat.waitFor();
    assert.equal(await flat.isChecked(), false);
    assert.equal(await el("#backdrop").inputValue(), "5");
    await el("#sweep").press("ArrowRight");
    assert.equal(await el('output[for="sweep"]').textContent(), "42° left");
    await el("#backdrop").press("ArrowRight");
    assert.equal(await el('output[for="backdrop"]').textContent(), "5.5 ft");
    await flat.press("Space");
    assert.ok(await flat.isChecked());
    await page.setViewportSize({ width: 1440, height: 900 });
    const portrait = el('#light .photo[aria-busy="false"] canvas:not([hidden])');
    await portrait.waitFor();
    assert.ok(await flat.isChecked());
    const firstLight = await el("#light .primary").getAttribute("href");
    assert.match(firstLight, /^\/studio\/#s=/);
    const backdrop = async (key) => {
      await el("#backdrop").press(key);
      await portrait.waitFor();
      return portrait.evaluate((canvas) => {
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.drawImage(canvas, 0, 0, canvas.width / 3, canvas.height, 0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data[1];
      });
    };
    const close = await backdrop("Home");
    assert.ok(close > (await backdrop("End")) + 10, "The distant backdrop should look darker");
    await el("#studio").scrollIntoViewIfNeeded();
    await el("#power").press("ArrowLeft");
    await el("#kelvin").press("ArrowRight");
    await ready();
    await click("#open-setup");
    await el("body.ready").waitFor();
    await page.waitForFunction(() => location.hash === "");
    assert.equal(await el("#title").inputValue(), "Two-light portrait");
    assert.equal(await role("spinbutton", "Output").inputValue(), "84");
    assert.equal(await role("spinbutton", "Temperature").inputValue(), "3700");
    assert.equal(await read(), null, "Previewing a setup must not write to the autosave");
    await page.goto("http://setlight.test" + firstLight);
    await el('[data-id="flat"]').waitFor();
    assert.equal(await el("#title").inputValue(), "First light");
    await select("model");
    assert.equal(await role("spinbutton", "Backdrop gap").inputValue(), "5.5");
    assert.equal(await read(), null);
    console.log("Landing page, responsive controls and handoff to the studio passed");
  },
  async rooms() {
    await press("?");
    await btn("About Setlight");
    assert.match(await el(".license-text").textContent(), /GNU GENERAL PUBLIC LICENSE/);
    await btn("Close");
    await btn("My Studio");
    await choose("Studio preset", "Airy Studio");
    assert.equal(await role("spinbutton", "Room height").inputValue(), "10.67");
    assert.equal((await read()).paper.visible, false);
    const lit = await pixels();
    await number("Daylight", 0);
    const unlit = await pixels();
    assert.ok(lit[0] > unlit[0] + 8);
    await number("Daylight", 60);
    const overcast = await pixels();
    await number("Time of day", "4:45 pm");
    assert.equal(await role("spinbutton", "Time of day").inputValue(), "4:45 PM");
    await number("Time of day", "later");
    assert.equal(await role("spinbutton", "Time of day").inputValue(), "4:45 PM");
    await number("Cloud cover", 0);
    await choose("Back wall faces", "Southwest");
    const { time, clouds, facing } = (await read()).room;
    assert.deepEqual({ time, clouds, facing }, { time: 1005, clouds: 0, facing: 225 });
    assert.ok((await pixels())[0] !== overcast[0]);
    await role("slider", "Time of day").press("ArrowRight");
    assert.equal(await role("spinbutton", "Time of day").inputValue(), "5:00 PM");
    assert.equal((await read()).room.time, 1020);
    await number("Room length", 34);
    await number("Room width", 24);
    await number("Room height", 14);
    await btn("Left");
    await choose("Wall material", "Beige");
    await choose("Opening", "Closed door");
    await click(".wall-bays button:nth-child(2)");
    await choose("Opening", "Small window");
    await choose("Window height", "High");
    await el("#fields").getByRole("button", { name: "Backdrop", exact: true }).click();
    await select("paper");
    await btn("Transform");
    await number("X position", 1);
    await number("Z position", 2);
    await number("Pan", 12);
    await btn("My Studio");
    await btn("Save studio");
    await page.getByLabel("Studio name").fill("My loft");
    await page.locator("#dialog form button").click();
    await choose("Studio preset", "Blackout studio");
    assert.equal(await role("slider", "Time of day").count(), 0);
    await page.reload();
    await el("body.ready").waitFor();
    await btn("My Studio");
    await btn("My loft");
    const restored = await read();
    assert.equal(restored.room.length, 34);
    assert.equal(restored.room.time, 1020);
    assert.equal(restored.room.width, 24);
    assert.equal(restored.room.height, 14);
    assert.equal(restored.room.walls.left.paint, "beige");
    assert.deepEqual(restored.room.walls.left.slots.slice(0, 2), ["door", "small"]);
    assert.equal(restored.room.walls.left.levels[1], "high");
    assert.equal(restored.paper.yaw, 12);
    assert.equal(restored.paper.x, 1);
    assert.equal(restored.paper.z, 2);
    await select("model");
    await choose("Face", "Heart");
    await choose("Hairstyle", "Curls");
    await choose("Body type", "Full");
    await choose("Outfit", "Turtleneck");
    await click("[data-key=rembrandt]");
    const after = await read();
    assert.deepEqual(after.room, restored.room);
    assert.equal(after.model.hairstyle, "curly");
    assert.equal(after.model.build, "full");
    assert.equal(after.model.face, "heart");
    assert.equal(after.model.outfit, "roll");
    await stable();
    await btn("My Studio");
    for (const width of [1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      await redraw();
      assert.ok(
        await el("#fields").evaluate((el) => el.clientWidth >= el.scrollWidth - 1),
        "Room inspector " + width,
      );
    }
    await page.goto(locationOf("#room=loft"));
    await el("#fields [aria-label='Room height']").waitFor();
    assert.equal(await el("#title").inputValue(), "Airy Studio");
    assert.equal(await role("spinbutton", "Room height").inputValue(), "10.67");
    await page.goto(locationOf("#model=short-white"));
    await el("button.picker[aria-label='Hairstyle, Short crop']").waitFor();
    assert.deepEqual(await read(), after);
    function locationOf(hash) {
      return pathToFileURL(resolve("index.html")).href + hash;
    }
    console.log("Room editor, window light, backdrop, local library and model controls passed");
  },
  motion: lightingMotion,
  aim: aimControls,
  studio: studioInteractions,
  async lighting() {
    const { outputFiles } = await build({
      entryPoints: ["tests/lighting.js"],
      bundle: true,
      write: false,
      loader: { ".bin": "binary" },
      target: "es2022",
    });
    await page.addScriptTag({ content: outputFiles[0].text });
    const results = await page.evaluate(() => window.checkLight());
    console.log("Grey card, blocked catchlights and sample order", results);
    for (const key of ["continuous", "gridded", "flash", "slow", "sun"])
      for (const code of results[key]) assert.ok(Math.abs(code - 118) <= 2, key + " grey card " + code);
    for (const code of results.half) assert.ok(Math.abs(code - 81) <= 3, "One stop down " + code);
    for (const code of results.deep) assert.ok(Math.abs(code - 19) <= 3, "Four stops down " + code);
    assert.ok(Math.max(...results.post) < 3, "The sun shines through a window frame");
    assert.ok(results.glint > 30, "Missing catchlight with an unobstructed softbox");
    assert.ok(results.ghost < 5, "A catchlight survives the flag");
    assert.ok(results.peak < 10, "The key light leaks past the flag");
    for (const [pupil, iris, white] of [...results.moving, ...results.finished]) {
      assert.ok(white > 20 && white > iris + 8 && iris > pupil + 3, "Eye detail lost under the overhead key");
    }
    assert.ok(
      results.unlit.flat().every((v) => v === 0),
      "Eyes glow with the light off",
    );
    assert.ok(results.edge < 6, "The preview differs from the photograph by " + results.edge);
    assert.ok(results.delta < 0.1, "Batch size or drag history changed the finished image");
    for (const [item, delta] of Object.entries(results.motion))
      assert.ok(delta < 3, `Moving the ${item} changed the face by ${delta.toFixed(1)} levels in one step`);
  },
  async exposure() {
    const first = await pixels();
    await btn("Histogram and light meter");
    assert.ok(await el(".meter canvas").isVisible());
    assert.match(await el(".meter").textContent(), /Strongest direct light = 0 EVKey light0.0 EV · f\/3.8/);
    await press("Escape");
    assert.ok(first[0] > 40 && first[2] > 20);
    await btn("Meter at 1 m");
    near(await pixels(), first);
    await number("Full power", 2000);
    assert.ok((await pixels())[0] < first[0] - 10);
    await page.reload();
    await el("body.ready").waitFor();
    assert.equal(await role("spinbutton", "Full power").inputValue(), "2000");
    await btn("Strobe");
    assert.equal((await read()).gear[0].output, 0);
    await btn("Meter at 1 m");
    await number("Full power f-stop · ISO 100", 11.3);
    assert.equal(await role("spinbutton", "Full power f-stop · ISO 100").inputValue(), "11.3");
    await choose("Modifier", "Softbox");
    assert.equal((await read()).gear[0].output, 0);
    const open = await pixels();
    await choose("Grid", "20°");
    assert.equal((await read()).gear[0].grid, 20);
    assert.ok((await pixels())[0] < open[0]);
    await choose("Modifier", "Umbrella");
    assert.equal((await read()).gear[0].grid, 0);
    assert.equal(await el('button.picker[aria-label^="Grid,"]').count(), 0);
    await btn("Reset preset");
    await number("Output", 15);
    const dim = await pixels();
    assert.ok(dim[0] < first[0] - 10);
    await press("Control+Meta+z");
    assert.equal((await read()).gear[0].power, 85);
    await press("Meta+Shift+z");
    assert.equal((await read()).gear[0].power, 15);
    await btn("Reset preset");
    assert.equal((await read()).gear[0].power, 85);
    await press("Meta+z");
    assert.equal((await read()).gear[0].power, 15);
    await press("Meta+Shift+z");
    await number("Temperature", 2400);
    const warm = await pixels();
    assert.ok(warm[2] < first[2]);
    await btn("Strobe");
    await choose("Power", "1/8");
    assert.equal((await read()).gear[0].stops, 3);
    await btn("Reset preset");
    await btn("Turn off Key light");
    await btn("Turn off Rim light");
    assert.deepEqual(await pixels(), [0, 0, 0]);
    await btn("Reset preset");
    console.log("Exposure, source controls, history and reset passed");
  },
  async scene() {
    await drag("#room .knob.y", 0, -50);
    assert.ok((await read()).gear[0].y > 7);
    await press("Meta+z");
    assert.equal((await read()).gear[0].y, 6.85);
    await drag("#room .hub", 45, 15, "Alt");
    assert.equal((await read()).gear[0].track, false);
    await btn("Rotate");
    await el("#room .ring").first().waitFor();
    assert.equal(await el("#room .ring").count(), 3);
    await btn("Move");
    await btn("Reset preset");
    await drag("#room .knob.x", 50, 0);
    assert.ok((await read()).gear[0].x > -3.5);
    await btn("Reset preset");
    await select("camera");
    await number("Focal length", 12);
    assert.equal((await read()).camera.lens, 12);
    await number("Focal length", 200);
    await choose("Sensor", "Micro Four Thirds");
    await btn("Full body");
    assert.ok((await read()).camera.z > 50);
    await btn("Landscape");
    await stable();
    assert.ok(await el("#photo").evaluate((n) => n.width > n.height));
    await btn("Transform");
    await number("Y position", -1);
    assert.ok((await read()).camera.y > 0);
    await btn("Reset preset");
    await select("model");
    await choose("Pose", "On a stool");
    assert.equal((await read()).model.pose, "stool");
    await choose("Pose", "On the floor");
    await btn("Framing");
    await role("menuitem", "Full body").click();
    assert.equal((await read()).camera.frame, "full");
    await select("paper");
    await btn("Paper #334360");
    assert.equal((await read()).paper.color, "#334360");
    await btn("Paper color");
    await el(".hex").fill("#d0f5b2");
    await el(".hex").press("Enter");
    await press("Escape");
    assert.equal((await read()).paper.color, "#d0f5b2");
    await add("Reflector");
    await choose("Surface", "Gold");
    await add("V-flat");
    await btn("Black");
    await btn("Transform");
    await number("Tilt", 46);
    await number("X position", 4);
    await add("Softbox");
    await number("Rated power", 500);
    const last = await read();
    assert.equal(last.gear[2].finish, "gold");
    assert.equal(last.gear[3].tilt, 46);
    assert.equal(last.gear[4].watts, 500);
    console.log("Gizmos, sensor, framing, pose, paper, panels and multiple lights passed");
  },
  async files() {
    await add("Flag");
    await btn("Duplicate");
    await btn("Remove");
    for (let i = 0; i < 12; i++) await add("Flag");
    const before = await positions();
    await page.evaluate(() => (document.querySelector("#list").scrollTop = 10000));
    assert.deepEqual(await positions(), before);
    assert.ok(await el("#list").evaluate((el) => el.scrollHeight > el.clientHeight));
    await page.reload();
    await stable();
    assert.equal(await el("#list .object").count(), 18);
    await btn("Reset preset");
    await btn("Capture or clear reference");
    await press("t");
    assert.ok(await el("#thirds").isVisible());
    assert.ok(await el("#wipe").isVisible());
    await btn("Compare");
    await press("t");
    await btn("Expand camera");
    assert.ok(await el("#room").isHidden());
    await btn("Split view");
    assert.ok(await el("#room").isVisible());
    const data = await output("setup.setlight", "Setup file");
    assert.equal(JSON.parse(data).version, 1);
    await click("[data-key=window]");
    await el("#import").setInputFiles("tests/.cache/setup.setlight");
    await stable();
    assert.equal((await read()).preset, "soft");
    await el("#import").setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await el("#dialog[open]").waitFor();
    await btn("Close");
    assert.equal((await read()).preset, "soft");
    console.log("Overflow, autosave, compare, views, file import and export passed");
  },
  async capture() {
    const image = await output("photo.png", "Camera image");
    assert.equal(image.readUInt32BE(20), 2048);
    const sheet = await output("sheet.png", "Setup sheet");
    assert.equal(sheet.readUInt32BE(16), 1920);
    console.log("High resolution image and setup sheet passed");
    await capture();
  },
  links,
  async layout() {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await stable();
    for (const [width, height] of [
      [1440, 900],
      [1280, 760],
      [1024, 768],
      [1024, 540],
      [860, 768],
      [667, 375],
      [568, 320],
      [390, 844],
      [360, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(160);
      assert.ok(await el("#room").evaluate((el) => el.clientHeight >= 140), width + " room height");
      assert.deepEqual(await el(".rotation .dial-cell:visible .dial-name").allTextContents(), [
        "Pan",
        "Tilt",
        "Roll",
      ]);
      if (width === 568) {
        await select("camera");
        await redraw();
        const mm = Number(await role("slider", "Studio zoom").getAttribute("aria-valuenow"));
        await drag("[data-control=lens] .dial", 15, 0);
        assert.ok((await read()).camera.lens > mm);
        await press("Meta+z");
        await select("key");
        await redraw();
      }
      assert.ok(await el("#fields").evaluate((el) => el.clientHeight >= 85), width + " inspector height");
      assert.ok(
        (await el("#presets").isVisible()) || (await el("#mobile button:last-child").isVisible()),
        width + " presets",
      );
      const over = await page.evaluate(() =>
        [...document.querySelectorAll("#bar,.bar,#tabs,#fields,#scene")]
          .filter((n) => n.scrollWidth > n.clientWidth + 2)
          .map((n) => n.id),
      );
      assert.deepEqual(over, [], String(width) + "px " + over.join(","));
    }
    await btn("Lighting presets");
    await role("menuitem", "Floor portrait").click();
    await click("#mobile button:nth-child(2)");
    await stable();
    assert.equal((await read()).model.pose, "floor");
    console.log("HTTP, mobile switching and layout passed");
  },
};
try {
  mkdirSync("tests/.cache", { recursive: true });
  if (!["landing", "lighting"].includes(section)) {
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await el("body.ready").waitFor();
  }
  await sections[section]();
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors.slice(0, 4));
  await browser.close();
  server.close();
}
