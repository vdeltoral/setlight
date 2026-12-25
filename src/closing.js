import { loadFigure } from "./figure.js";
import { Studio } from "./studio.js";
import { Photo } from "./photo.js";
import { firstLight } from "./examples.js";
import { encodeSetup } from "./files.js";

const root = document.querySelector("#light");
const $ = (q) => root.querySelector(q);
const picture = $(".photo"),
  controls = $(".sweep"),
  angle = $("#sweep"),
  gap = $("#backdrop"),
  flat = $("#vflat"),
  link = $(".primary"),
  tall = matchMedia("(max-width: 760px)");
let canvas = $("canvas"),
  studio,
  photo,
  frames,
  rendering = 0,
  visible = false,
  edited = false,
  revision = 0;

function readout(input, text) {
  input.nextElementSibling.textContent = text;
  input.setAttribute("aria-valuetext", text);
  input.style.setProperty(
    "--value",
    ((input.valueAsNumber - input.min) / (input.max - input.min)) * 100 + "%",
  );
}
function update() {
  const a = angle.valueAsNumber;
  readout(angle, a ? Math.abs(a) + "° " + (a < 0 ? "left" : "right") : "Front");
  readout(gap, gap.value + " ft");
  if (photo) picture.setAttribute("aria-busy", "true");
  if (!rendering) rendering = requestAnimationFrame(render);
}
async function share(s) {
  const id = ++revision;
  try {
    const encoded = await encodeSetup(s);
    if (id === revision) link.href = "/studio/#s=" + encoded;
  } catch {
    if (id === revision) link.href = "/studio/";
  }
}
function render() {
  rendering = 0;
  const a = angle.valueAsNumber;
  if (photo) {
    const s = firstLight({ angle: a, gap: gap.valueAsNumber, flat: flat.checked, tall: tall.matches });
    studio.set(s);
    photo.set(s, true);
    if (visible) photo.start();
    if (edited) share(s);
  } else if (frames) {
    const ctx = canvas.getContext("2d", { alpha: false });
    const at = (a + 120) / 12,
      i = Math.floor(at);
    ctx.globalAlpha = 1;
    ctx.drawImage(frames[i], 0, 0);
    if (at > i) {
      ctx.globalAlpha = at - i;
      ctx.drawImage(frames[i + 1], 0, 0);
    }
    canvas.hidden = false;
  }
}

// Without WebGL the pre-rendered views still support the key light and dragging.
async function stills() {
  const id = ++revision;
  frames = null;
  canvas.hidden = true;
  controls.hidden = true;
  const shape = tall.matches ? "tall" : "wide";
  try {
    const images = await Promise.all(
      Array.from({ length: 21 }, async (_, i) => {
        const img = new Image();
        img.src = `/img/hero/${shape}-${String(i).padStart(2, "0")}.webp`;
        await img.decode();
        return img;
      }),
    );
    if (id !== revision) return;
    frames = images;
    canvas.width = images[0].naturalWidth;
    canvas.height = images[0].naturalHeight;
    controls.hidden = false;
    update();
  } catch {
    // Keep the original picture if a frame failed to load.
  }
}
function fallback() {
  photo?.stop();
  photo = studio = null;
  picture.removeAttribute("aria-busy");
  $(".modifiers").hidden = true;
  link.href = "/studio/";
  const next = canvas.cloneNode();
  canvas.replaceWith(next);
  canvas = next;
  stills();
}
function resize() {
  if (!photo) return stills();
  if (tall.matches) photo.resize(720, 1120);
  else photo.resize(1440, 900);
  update();
}
async function start() {
  try {
    await loadFigure();
    studio = new Studio();
    photo = new Photo(canvas, studio, (progress) => {
      picture.setAttribute("aria-busy", progress < 1);
      if (edited || progress >= 1) canvas.hidden = false;
    });
    canvas.addEventListener("webglcontextlost", fallback, { once: true });
    controls.hidden = $(".modifiers").hidden = false;
    resize();
  } catch {
    fallback();
  }
  tall.addEventListener("change", resize);
}

function edit() {
  edited = true;
  update();
}
controls.addEventListener("input", edit);
angle.addEventListener("keydown", (e) => {
  const step = { ArrowLeft: -6, ArrowDown: -6, ArrowRight: 6, ArrowUp: 6 }[e.key];
  if (!step) return;
  e.preventDefault();
  angle.valueAsNumber += step;
  edit();
});
let x, from;
picture.addEventListener("pointerdown", (e) => {
  if (e.button || !e.isPrimary || controls.hidden) return;
  x = e.clientX;
  from = angle.valueAsNumber;
  picture.setPointerCapture(e.pointerId);
});
picture.addEventListener("pointermove", (e) => {
  if (!picture.hasPointerCapture(e.pointerId)) return;
  angle.value = from + ((e.clientX - x) / picture.clientWidth) * 320;
  edit();
});
picture.addEventListener("dragstart", (e) => e.preventDefault());

let started = false;
const observer = new IntersectionObserver(
  ([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) photo?.stop();
    else if (!started) {
      started = true;
      start();
    } else photo?.start();
  },
  { rootMargin: "200px" },
);
observer.observe(root);
