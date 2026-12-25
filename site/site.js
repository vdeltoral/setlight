const $ = (q, from = document) => from.querySelector(q);
const still = matchMedia("(prefers-reduced-motion: reduce)");
const menu = $(".menu"),
  nav = $("#nav"),
  header = $(".top");
function closeMenu() {
  menu.setAttribute("aria-expanded", "false");
}
menu.addEventListener("click", () => {
  if (menu.getAttribute("aria-expanded") === "true") return closeMenu();
  menu.setAttribute("aria-expanded", "true");
  $("a", nav).focus({ preventScroll: true });
});
nav.addEventListener("click", closeMenu);
document.addEventListener("click", (e) => {
  if (!header.contains(e.target)) closeMenu();
});
header.addEventListener("focusout", (e) => {
  if (!header.contains(e.relatedTarget)) closeMenu();
});
header.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menu.focus();
  }
});

const gallery = $("#gallery"),
  steps = $(".steps"),
  [previous, next] = steps.children;
function updateSteps() {
  previous.disabled = gallery.scrollLeft <= 1;
  next.disabled = gallery.scrollLeft >= gallery.scrollWidth - gallery.clientWidth - 1;
}
for (const caption of gallery.querySelectorAll("span")) {
  caption.insertAdjacentHTML(
    "beforeend",
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#arrow" /></svg>',
  );
}
for (const [index, button] of [previous, next].entries()) {
  button.addEventListener("click", () => {
    const gap = parseFloat(getComputedStyle(gallery).columnGap);
    const stride = gallery.firstElementChild.getBoundingClientRect().width + gap;
    const columns = Math.round(gallery.clientWidth / stride);
    gallery.scrollBy({
      left: (index ? 1 : -1) * columns * stride,
      behavior: still.matches ? "instant" : "smooth",
    });
  });
}
steps.hidden = false;
gallery.addEventListener("scroll", updateSteps);
new ResizeObserver(updateSteps).observe(gallery);

// Blend the two nearest of 21 pre-rendered key light angles.
const closing = $("#light"),
  photo = $(".photo", closing),
  canvas = $("canvas", closing),
  ctx = canvas.getContext("2d", { alpha: false }),
  slider = $("#sweep"),
  readout = $("output", closing),
  tall = matchMedia("(max-width: 760px)");
const count = 21,
  rest = 6;
let frames = [],
  at = rest;

function show(value) {
  at = Math.min(count - 1, Math.max(0, value));
  const angle = Math.round(at * 12 - 120);
  slider.value = at;
  slider.style.setProperty("--value", (at / (count - 1)) * 100 + "%");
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
  $(".sweep", closing).hidden = false;
}
slider.addEventListener("input", () => {
  show(+slider.value);
});
slider.addEventListener("keydown", (e) => {
  const move = { ArrowLeft: -0.5, ArrowDown: -0.5, ArrowRight: 0.5, ArrowUp: 0.5 }[e.key];
  if (!move) return;
  e.preventDefault();
  show(at + move);
});
let grab = null;
photo.addEventListener("pointerdown", (e) => {
  if (e.button || !frames.length) return;
  grab = { x: e.clientX, at };
  photo.setPointerCapture(e.pointerId);
});
photo.addEventListener("pointermove", (e) => {
  if (grab) show(grab.at + ((e.clientX - grab.x) / photo.clientWidth) * count * 1.3);
});
for (const type of ["pointerup", "pointercancel"]) photo.addEventListener(type, () => (grab = null));
photo.addEventListener("dragstart", (e) => e.preventDefault());

const prepare = new IntersectionObserver(
  ([entry]) => {
    if (!entry.isIntersecting) return;
    prepare.disconnect();
    const request = () =>
      load().catch(() => {
        $(".sweep", closing).hidden = true;
      });
    request();
    tall.addEventListener("change", () => {
      frames = [];
      canvas.hidden = true;
      request();
    });
  },
  { rootMargin: "200px" },
);
prepare.observe(closing);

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

const roomView = $(".space-view");
for (const button of document.querySelectorAll("[data-space]")) {
  button.addEventListener("click", () => {
    for (const b of document.querySelectorAll("[data-space]")) b.setAttribute("aria-pressed", b === button);
    const key = button.dataset.space;
    roomView.href = "/studio/#room=" + key;
    const name = button.firstElementChild.textContent;
    $("img", roomView).src = "/img/room-" + key + ".webp";
    $("img", roomView).alt = name + " · " + button.lastElementChild.textContent;
    $(".button span", roomView).textContent = "Open " + name;
  });
}
for (const button of document.querySelectorAll("[data-tone]")) {
  button.addEventListener("click", () => {
    for (const b of document.querySelectorAll("[data-tone]")) b.setAttribute("aria-pressed", b === button);
    for (const a of document.querySelectorAll("[data-subject]")) {
      const key = a.dataset.subject + "-" + button.dataset.tone;
      $("img", a).src = "/img/model-" + key + ".webp";
      a.href = "/studio/#model=" + key;
    }
  });
}
