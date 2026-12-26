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

for (const wipe of document.querySelectorAll("[data-wipe]")) {
  const range = $("input", wipe);
  range.addEventListener("input", () => wipe.style.setProperty("--at", range.value + "%"));
}
const lens = document.querySelectorAll("[data-lens] img"),
  stops = document.querySelectorAll("[data-aperture] button");
let stop = 0;
stops.forEach((button, i) =>
  button.addEventListener("click", async () => {
    stop = i;
    stops.forEach((b, j) => b.setAttribute("aria-pressed", i === j));
    // Keep the other picture up until this one can be drawn.
    lens[i].loading = "eager";
    await lens[i].decode().catch(() => {});
    if (stop === i) lens.forEach((img, j) => img.classList.toggle("off", i !== j));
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
