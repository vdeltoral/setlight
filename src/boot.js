import { loadFigure } from "./figure.js";
import { error } from "./ui.js";

loadFigure()
  .then(() => import("./main.js"))
  .catch((e) => {
    console.error(e);
    error("Couldn't load studio", "Check the connection, then reload the page.");
  });
if (document.querySelector("link[rel=manifest]"))
  navigator.serviceWorker?.register("/studio/sw.js", { scope: "/studio/" }).catch(() => {});
