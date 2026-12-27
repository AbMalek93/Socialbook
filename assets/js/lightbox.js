/* lightbox.js - Click any post photo to view it large.
   Close with the X button, Esc, or by clicking the dark area. Use the arrow keys or buttons to move between photos. */
(() => {
  let root, img, caption, list = [], index = 0, opener = null;
  const icon = (n) => `<svg class="icon"><use href="#i-${n}"/></svg>`;

  function build() {
    root = document.createElement("div");
    root.className = "lightbox"; root.hidden = true;
    root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Photo viewer");
    root.innerHTML = `
      <button class="lightbox__btn lightbox__close" aria-label="Close">${icon("close")}</button>
      <button class="lightbox__btn lightbox__nav lightbox__prev" aria-label="Previous photo">${icon("prev")}</button>
      <figure class="lightbox__figure"><img class="lightbox__img" alt=""><figcaption class="lightbox__caption"></figcaption></figure>
      <button class="lightbox__btn lightbox__nav lightbox__next" aria-label="Next photo">${icon("next")}</button>`;
    document.body.appendChild(root);
    img = root.querySelector(".lightbox__img"); caption = root.querySelector(".lightbox__caption");
    root.querySelector(".lightbox__close").onclick = close;
    root.querySelector(".lightbox__prev").onclick = () => go(-1);
    root.querySelector(".lightbox__next").onclick = () => go(1);
    root.addEventListener("click", (e) => { if (e.target === root || e.target.classList.contains("lightbox__figure")) close(); });
  }

  function show(i) {
    index = (i + list.length) % list.length;
    const el = list[index];
    img.src = el.currentSrc || el.src;
    img.alt = el.alt;
    const who = el.closest(".post") ? el.closest(".post").querySelector(".post__head b").textContent : "";
    caption.textContent = (who ? who + " · " : "") + (index + 1) + " of " + list.length;
    root.classList.toggle("is-single", list.length < 2);
  }
  const go = (step) => show(index + step);

  function open(el) {
    if (!root) build();
    list = el.closest(".chatbox") ? [...document.querySelectorAll(".chatbox img.chat-img")] : [...document.querySelectorAll("img.post__image")];
    opener = el;
    show(list.indexOf(el));
    root.hidden = false;
    document.body.style.overflow = "hidden";
    root.querySelector(".lightbox__close").focus();
  }
  function close() {
    root.hidden = true; img.removeAttribute("src");
    document.body.style.overflow = "";
    if (opener && document.contains(opener)) opener.focus();
  }

  document.addEventListener("click", (e) => { const el = e.target.closest("img.post__image, img.chat-img"); if (el) open(el); });
  document.addEventListener("keydown", (e) => {
    if (root && !root.hidden) {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft" && list.length > 1) go(-1);
      else if (e.key === "ArrowRight" && list.length > 1) go(1);
    } else if (e.key === "Enter" && e.target.matches && e.target.matches("img.post__image, img.chat-img")) { e.preventDefault(); open(e.target); }
  });
})();
