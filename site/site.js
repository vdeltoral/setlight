// The hero is a set of renders with the key light at 21 angles. Blending the
// two nearest gives a continuous move.
const $ = (q, from = document) => from.querySelector(q);
const hero = $("#hero"),
  photo = $(".photo", hero),
  canvas = $("canvas", hero),
  ctx = canvas.getContext("2d", { alpha: false }),
  slider = $("#sweep"),
  readout = $("output", hero),
  tall = matchMedia("(max-width: 760px)"),
  still = matchMedia("(prefers-reduced-motion: reduce)");
const count = 21,
  rest = 6;
let frames = [],
  at = rest,
  sweep = 0;

function show(value) {
  at = Math.min(count - 1, Math.max(0, value));
  const angle = Math.round(at * 12 - 120);
  slider.value = at;
  readout.textContent = angle ? Math.abs(angle) + "° " + (angle < 0 ? "left" : "right") : "Front";
  slider.setAttribute("aria-valuetext", readout.textContent);
  if (!frames.length) return;
  const first = Math.floor(at),
    blend = at - first;
  ctx.globalAlpha = 1;
  ctx.drawImage(frames[first], 0, 0);
  if (blend > 0.002) {
    ctx.globalAlpha = blend;
    ctx.drawImage(frames[first + 1], 0, 0);
  }
}
async function load() {
  const shape = tall.matches ? "tall" : "wide";
  const set = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const img = new Image();
      img.src = `/img/hero/${shape}-${String(i).padStart(2, "0")}.webp`;
      await img.decode();
      return img;
    }),
  );
  if (shape !== (tall.matches ? "tall" : "wide")) return;
  frames = set;
  canvas.width = set[0].naturalWidth;
  canvas.height = set[0].naturalHeight;
  show(at);
  canvas.hidden = false;
  $(".sweep", hero).hidden = false;
}
// Once, on arrival: the light swings around the model and settles.
function arrive() {
  if (still.matches || scrollY > innerHeight / 2) return;
  const start = performance.now(),
    from = rest,
    far = 15;
  const step = (now) => {
    const t = Math.min(1, (now - start) / 2600);
    const out = t < 0.42 ? 1 - (1 - t / 0.42) ** 3 : 1 - (1 - (1 - (t - 0.42) / 0.58) ** 4);
    show(from + (far - from) * out);
    if (t < 1) sweep = requestAnimationFrame(step);
  };
  sweep = requestAnimationFrame(step);
}
const stop = () => cancelAnimationFrame(sweep);
slider.addEventListener("input", () => {
  stop();
  show(+slider.value);
});
slider.addEventListener("keydown", (e) => {
  const move = { ArrowLeft: -0.5, ArrowDown: -0.5, ArrowRight: 0.5, ArrowUp: 0.5 }[e.key];
  if (!move) return;
  e.preventDefault();
  stop();
  show(at + move);
});
let grab = null;
photo.addEventListener("pointerdown", (e) => {
  if (e.button || !frames.length) return;
  stop();
  grab = { x: e.clientX, at };
  photo.setPointerCapture(e.pointerId);
});
photo.addEventListener("pointermove", (e) => {
  if (grab) show(grab.at + ((e.clientX - grab.x) / photo.clientWidth) * count * 1.3);
});
for (const type of ["pointerup", "pointercancel"]) photo.addEventListener(type, () => (grab = null));
photo.addEventListener("dragstart", (e) => e.preventDefault());

const ready = () =>
  load().then(
    () => arrive(),
    () => {},
  );
if (document.readyState === "complete") ready();
else addEventListener("load", ready, { once: true });
tall.addEventListener("change", () => {
  frames = [];
  canvas.hidden = true;
  load().catch(() => {});
});

for (const wipe of document.querySelectorAll("[data-wipe]")) {
  const range = $("input", wipe);
  range.addEventListener("input", () => wipe.style.setProperty("--at", range.value + "%"));
}
const lens = document.querySelectorAll("[data-lens] img"),
  stops = document.querySelectorAll("[data-aperture] button");
stops.forEach((button, i) =>
  button.addEventListener("click", () => {
    stops.forEach((b, j) => b.setAttribute("aria-pressed", i === j));
    lens.forEach((img, j) => (img.hidden = i !== j));
  }),
);
