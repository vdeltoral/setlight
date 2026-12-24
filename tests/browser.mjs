import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
async function lightingMotion() {
  await click("[data-key=clamshell]");
  await select("disc");
  await stable();
  // Check the penumbra under the chin on every presented frame, including
  // the transition from a converged image to a moving reflector and back.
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
  await drag("#room .knob.x", 14, 0);
  await stable();
  const { peak, frames } = await probe.evaluate((f) => f());
  await probe.dispose();
  assert.ok((await read()).gear[1].x > 0);
  assert.ok(frames >= 3, "The live preview must respond during the drag");
  assert.ok(peak < 12, "Reflector motion flashed by " + peak + " levels under the chin");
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
  await drag("#room .knob.y", 0, -32);
  assert.deepEqual((await read()).gear[0].aim, next.aim);
  await btn("Aim at face");
  assert.equal((await read()).gear[0].aim, null);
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
  // The key stand is just a few pixels wide. Start slightly beside it at this viewport.
  const initial = (await read()).gear[0];
  await page.mouse.move(114, 410);
  await redraw();
  assert.equal(await el("#room canvas").evaluate((n) => getComputedStyle(n).cursor), "move");
  await page.mouse.down();
  await page.mouse.move(143, 424, { steps: 4 });
  await page.mouse.up();
  await inMove();
  assert.notEqual((await read()).gear[0].x, initial.x);
  assert.equal((await read()).gear[0].track, initial.track);
  await press("Meta+z");
  assert.deepEqual((await read()).gear[0], initial);
  await click("#room .target.light");
  await redraw();
  await page.mouse.move(159, 323);
  await page.mouse.down();
  await page.mouse.move(186, 335, { steps: 4 });
  await page.mouse.up();
  await inMove();
  assert.notEqual((await read()).gear[0].x, initial.x);
  await press("Meta+z");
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
  assert.deepEqual(moved.aim, old.aim);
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
  await btn("Composition grid");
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
    "Moving after aim, stand selection, direct dials, snoot focus, context menus and right-drag passed",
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
try {
  mkdirSync("tests/.cache", { recursive: true });
  await page.goto(pathToFileURL(resolve("index.html")).href);
  const first = await pixels();
  await btn("Histogram and light meter");
  assert.ok(await el(".meter canvas").isVisible());
  assert.match(await el(".meter").textContent(), /Strongest direct light = 0 EVKey light0.0 EV/);
  await press("Escape");
  assert.ok(first[0] > 40 && first[2] > 20);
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
  await lightingMotion();
  await aimControls();
  await studioInteractions();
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
  await btn("Duplicate");
  await btn("Remove");
  for (let i = 0; i < 9; i++) await add("Flag");
  const before = await positions();
  await page.evaluate(() => (document.querySelector("#list").scrollTop = 10000));
  assert.deepEqual(await positions(), before);
  assert.ok(await el("#list").evaluate((el) => el.scrollHeight > el.clientHeight));
  await page.reload();
  await stable();
  assert.equal(await el("#list .object").count(), 17);
  await btn("Reset preset");
  await btn("Capture or clear reference");
  await btn("Composition grid");
  assert.ok(await el("#thirds").isVisible());
  assert.ok(await el("#wipe").isVisible());
  await btn("Compare");
  await btn("Composition grid");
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
  const image = await output("photo.png", "Camera image");
  assert.equal(image.readUInt32BE(20), 2048);
  const sheet = await output("sheet.png", "Setup sheet");
  assert.equal(sheet.readUInt32BE(16), 1920);
  console.log("High resolution image and setup sheet passed");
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
  assert.deepEqual(errors, []);
  console.log("HTTP, mobile switching and layout passed");
} finally {
  if (errors.length) console.error(errors.slice(0, 4));
  await browser.close();
  server.close();
}
