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
  await stable();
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
