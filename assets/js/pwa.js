/* pwa.js - Registers the service worker, shows an "offline" notice, and offers a "Reload" button when a new version is ready.
   The service worker only runs on HTTPS or localhost (not when a page is opened straight from a folder). */
(() => {
  /* Notices (offline / update) */
  const box = document.createElement("div");
  box.className = "netbars"; box.setAttribute("aria-live", "polite");
  const offline = document.createElement("div");
  offline.className = "netbar"; offline.textContent = "You are offline. Some features need a connection."; offline.hidden = true;
  box.appendChild(offline);
  const sync = () => { offline.hidden = navigator.onLine; };
  document.addEventListener("DOMContentLoaded", () => { document.body.appendChild(box); sync(); });
  addEventListener("online", sync); addEventListener("offline", sync);

  /* Service worker */
  if (!("serviceWorker" in navigator)) return;
  const allowed = location.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  if (!allowed) return;

  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloading) { reloading = true; location.reload(); } });

  function offerUpdate(worker) {
    if (box.querySelector(".netbar--update")) return;
    const bar = document.createElement("div");
    bar.className = "netbar netbar--update";
    bar.innerHTML = `A new version is ready. <button type="button">Reload</button>`;
    bar.querySelector("button").addEventListener("click", () => worker.postMessage("SKIP_WAITING"));
    box.appendChild(bar);
  }

  navigator.serviceWorker.register("sw.js").then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      if (w) w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offerUpdate(w); });
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); }); // look for updates when you come back to the app
  }).catch(() => {});
})();
