/* app.js - Feed, profile and comments.
   Two modes: Supabase (Auth.remote, shared data) or local demo (data stays in this browser).
   Sections are independent: edit one without touching the rest. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const remote = Auth.remote;
  let user = null;

  const icon = (n) => `<svg class="icon"><use href="#i-${n}"/></svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const count = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(".0", "") + "k" : String(n));
  const avatarImg = (id, cls = "") => `<img class="avatar ${cls}" src="${avatar(id)}" alt="" loading="lazy">`;
  const nameOf = (id) => (id === "me" ? user.name : PEOPLE[id].name);
  const lget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const lset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const monthYear = (ts) => new Date(ts).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  const timeAgo = (ts) => {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return "Just now";
    if (m < 60) return m + " min ago";
    if (m < 1440) return Math.floor(m / 60) + " h ago";
    return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  };
  // Round avatar with initials, for members without a photo.
  const initialsUri = (name) => {
    const ini = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
    let hue = 0; for (const c of name) hue = (hue * 31 + c.charCodeAt(0)) % 360;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'><rect width='96' height='96' fill='hsl(${hue} 45% 38%)'/><text x='48' y='61' font-family='Arial,sans-serif' font-size='38' font-weight='700' text-anchor='middle' fill='white'>${esc(ini)}</text></svg>`;
    return "data:image/svg+xml," + encodeURIComponent(svg);
  };
  const myFace = () => user.avatarUrl || (remote ? initialsUri(user.name) : avatar("me"));
  const isMe = (id) => id === "me" || id === user.id;
  window.SB = Object.assign(window.SB || {}, { esc, initialsUri, timeAgo }); // shared with chat.js

  /* ---------- Your profile data (name, photo) ---------- */
  const profileKey = () => "sb_profile_" + user.email;
  const localProfile = () => lget(profileKey(), {});

  async function loadMyProfile() {
    if (remote) {
      try { const p = await Api.profile(user.id, user); user.name = p.name; user.avatarUrl = p.avatar; } catch (e) {}
    } else {
      const lp = localProfile();
      if (!lp.joined) { lp.joined = Date.now(); lset(profileKey(), lp); }
      user.name = lp.name || user.name; user.avatarUrl = lp.avatar || "";
    }
  }
  function refreshMe() {
    $$(".user-name").forEach((el) => (el.textContent = user.name));
    $$("[data-my-avatar]").forEach((el) => (el.src = myFace()));
  }

  /* ---------- Account menu ---------- */
  function setupMenu() {
    const btn = $("#menu-btn"), menu = $("#menu");
    const close = () => { menu.classList.remove("is-open"); btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", (e) => { e.stopPropagation(); btn.setAttribute("aria-expanded", menu.classList.toggle("is-open")); });
    document.addEventListener("click", (e) => { if (!menu.contains(e.target)) close(); });
    menu.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    const themeBtn = $("#theme-btn");
    themeBtn.setAttribute("aria-pressed", Theme.isDark());
    themeBtn.addEventListener("click", () => themeBtn.setAttribute("aria-pressed", Theme.toggle() === "dark"));
    $("#logout-btn").addEventListener("click", async () => { await Auth.logOut(); location.href = "login.html"; });
  }

  /* ---------- Local mode: your own posts, comments and videos ---------- */
  const storeKey = () => "sb_posts_" + user.email;
  const loadMine = () => lget(storeKey(), []);
  const saveMine = (list) => lset(storeKey(), list);
  const STATIC = POSTS.map((p, i) => ({ ...p, key: "s" + i }));
  const allComments = () => lget("sb_comments", {});

  function localPosts() {
    let all = [...loadMine().map((p) => ({ ...p, mine: true })), ...STATIC];
    if (filter.groupId) all = all.filter((p) => p.group === filter.groupId); else all = all.filter((p) => !p.group); // group posts stay in their group
    all = all.filter((p) => !!p.archived === !!filter.archived); // archived posts only show in the Archive view
    if (filter.videoOnly) all = all.filter((p) => p.video || p.videoUrl);
    if (filter.pageId) all = all.filter((p) => p.page === filter.pageId);
    if (filter.authorId) all = all.filter((p) => p.author === filter.authorId && !p.page); // page posts are not on your own profile
    if (filter.photosOnly) all = all.filter((p) => p.image);
    return all.map((p) => ({ ...p, comments: (allComments()[p.id || p.key] || []).length, ...(p.page ? { pageId: p.page, authorName: p.pageName } : {}) }));
  }

  const MAX_VIDEO_MB = 50;
  const openDB = () => new Promise((res, rej) => {
    const r = indexedDB.open("socialbook", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("videos");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const idb = async (mode, fn) => {
    const db = await openDB();
    return new Promise((res, rej) => { const req = fn(db.transaction("videos", mode).objectStore("videos")); req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
  };
  const videoPut = (id, blob) => idb("readwrite", (st) => st.put(blob, String(id)));
  const videoGet = (id) => idb("readonly", (st) => st.get(String(id)));
  const videoDel = (id) => idb("readwrite", (st) => st.delete(String(id))).catch(() => {});
  async function hydrateVideos(root) {
    for (const v of root.querySelectorAll("video[data-blob]")) {
      if (v.getAttribute("src")) continue;
      try { const blob = await videoGet(v.dataset.blob); if (blob) v.src = URL.createObjectURL(blob); } catch (e) {}
    }
  }

  const EMOJI = { like: "👍", love: "❤️", haha: "😂", wow: "😮", sad: "😢", angry: "😡" };

  /* ---------- Post markup ---------- */
  const remotePosts = new Map();

  function mediaHTML(p) {
    if (p.videoUrl) return `<video class="post__video" controls preload="metadata" playsinline src="${esc(p.videoUrl)}"></video>`;
    if (p.video) {
      const src = p.video === true ? `data-blob="${p.id}"` : `src="${video(p.video)}" onerror="console.warn('Video not found:', this.src)"`;
      return `<video class="post__video" controls preload="metadata" playsinline ${src}></video>`;
    }
    const url = p.imageUrl || (p.image && (p.image.startsWith("data:") ? p.image : photo(p.image)));
    if (!url) return "";
    return `<img class="post__image" tabindex="0" src="${esc(url)}" alt="Photo shared by ${esc(p.authorName || nameOf(p.author))}" loading="lazy" onerror="console.warn('Image not found:', this.src); this.remove()">`;
  }
  const photoTile = (p) => mediaHTML(p).replace('class="post__image"', 'class="post__image photo-tile"');

  const postCache = new Map(); // posts by key, so menu actions can find them
  let postState = { saved: new Set(), muted: new Set() };
  const PRIVACY = [["public", "Public", "Anyone on Socialbook"], ["friends", "Friends", "Only your friends"], ["only_me", "Only me", "Only you can see it"]];
  const CPOLICY = [["everyone", "Everyone", "Anyone who can see the post"], ["friends", "Friends", "Only your friends"], ["nobody", "No one", "Comments are turned off"]];

  function menuItems(p) {
    const key = String(p.id || p.key), reel = !!(p.video || p.videoUrl);
    const it = (act, label, cls = "") => `<button class="menu__item ${cls}" role="menuitem" data-pm="${act}">${label}</button>`;
    const saved = postState.saved.has(key), muted = postState.muted.has(key);
    const common = [it("save", (saved ? "Unsave " : "Save ") + (reel ? "reel" : "post")), it("mute", `Turn ${muted ? "on" : "off"} notifications for this post`), it("share", "Share"), it("copy", "Copy link")];
    if (!p.mine) return common.join("");
    return [it("edit", "Edit post"), it("privacy", "Edit privacy"), it("cpolicy", "Who can comment on your post"), ...common,
      it("archive", p.archived ? "Restore from archive" : "Move to archive"), it("delete", "Delete post", "menu__item--danger")].join("");
  }

  function postHTML(p) {
    postCache.set(String(p.id || p.key), p);
    const noComment = p.commentPolicy === "nobody" && !p.mine;
    const when = esc(p.ts ? timeAgo(p.ts) : p.date) + (p.edited ? " · Edited" : "") + (p.privacy === "friends" ? " · Friends" : p.privacy === "only_me" ? " · Only me" : "");
    const name = p.authorName || nameOf(p.author);
    const aid = p.authorId || p.author;
    const face = p.authorName ? (p.avatarUrl || initialsUri(p.authorName)) : (p.author === "me" ? myFace() : avatar(p.author));
    const link = p.pageId ? "#p/" + encodeURIComponent(p.pageId) : "#u/" + encodeURIComponent(aid);
    const reaction = p.reaction || (p.liked ? "like" : null);
    const baseLikes = reaction ? p.likes - 1 : p.likes; // count without your own reaction
    return `
    <article class="card post" data-key="${p.id || p.key}" ${p.id ? `data-id="${p.id}"` : ""}>
      <header class="post__head">
        <a href="${link}" aria-label="${esc(name)}'s profile"><img class="avatar" src="${face}" alt="" loading="lazy"></a>
        <div><a class="post__author" href="${link}"><b>${esc(name)}</b></a><time>${when}</time></div>
        <div class="pmenu-wrap"><button class="icon-btn" data-menu aria-haspopup="true" aria-expanded="false" aria-label="Post options">${icon("dots")}</button><div class="menu pmenu" role="menu">${menuItems(p)}</div></div>
      </header>
      ${p.text ? `<p class="post__text">${esc(p.text)}${p.tags ? `<span class="post__tags"><br>${p.tags.map((t) => `<a href="#">${esc(t)}</a>`).join("")}</span>` : ""}</p>` : ""}
      ${mediaHTML(p)}
      <footer class="post__foot">
        <div class="react">
          <div class="reactbar" role="group" aria-label="Choose a reaction">${Object.entries(EMOJI).map(([k, e]) => `<button data-react="${k}" aria-label="${k}">${e}</button>`).join("")}</div>
          <button class="action" data-like="${baseLikes}" data-kind="${reaction || ""}" aria-pressed="${!!reaction}"><span class="react__icon">${reaction ? EMOJI[reaction] : icon("heart")}</span><span>${count(p.likes)}</span></button>
        </div>
        <button class="action" data-toggle-comments aria-expanded="false" aria-label="Comments">${icon("chat")}<span data-ccount>${count(p.comments)}</span></button>
        <button class="action">${icon("share")}<span>Share</span></button>
        <div class="post__seen">${["mark", "bill", "elon", "jeff"].map((id) => avatarImg(id, "avatar--xs")).join("")}</div>
      </footer>
      <section class="comments" hidden>
        <div class="comments__list"></div>
        ${noComment ? `<p class="comments__empty">Comments are turned off for this post.</p>` : `<form class="comments__form"><input name="c" maxlength="1000" autocomplete="off" placeholder="Write a comment…" aria-label="Write a comment"><button class="btn btn--primary" type="submit">Send</button></form>`}
      </section>
    </article>`;
  }

  /* ---------- Feed loading (home, a profile's posts, or a profile's photos) ---------- */
  const feed = () => $("#posts");
  let filter = {}, shown = 0, page = 0, token = 0;
  const message = (text) => feed().insertAdjacentHTML("beforeend", `<p class="card empty" id="feed-msg">${esc(text)}</p>`);

  async function showMorePosts() {
    const mine = token, more = $("#more-btn");
    more.disabled = true;
    try {
      let items, done;
      if (remote) {
        items = await Api.list(page, user, filter); page++;
        done = items.length < Api.pageSize;
        items.forEach((r) => remotePosts.set(String(r.id), r));
      } else {
        const all = localPosts();
        items = all.slice(shown, shown + CONFIG.postsPerPage); shown += items.length;
        done = shown >= all.length;
      }
      if (mine !== token) return;
      feed().insertAdjacentHTML("beforeend", items.map(filter.photosOnly ? photoTile : postHTML).join(""));
      if (!feed().children.length) message(filter.photosOnly ? "No photos yet." : filter.videoOnly ? "No reels yet." : filter.archived ? "Your archive is empty." : "No posts yet.");
      more.hidden = done;
      hydrateVideos(feed());
    } catch (e) { if (mine === token) message("Could not load posts: " + e.message); }
    more.disabled = false;
  }

  function resetFeed(next) {
    filter = next; shown = 0; page = 0; token++;
    feed().innerHTML = ""; feed().classList.toggle("is-grid", !!next.photosOnly);
    remotePosts.clear(); $("#more-btn").hidden = true;
    return showMorePosts();
  }

  /* ---------- Likes, delete ---------- */
  async function deletePost(card) {
    if (!confirm("Delete this post?")) return;
    const id = card.dataset.id;
    if (remote) {
      try { await Api.remove(remotePosts.get(id)); remotePosts.delete(id); } catch (e) { alert("Could not delete: " + e.message); return; }
    } else { saveMine(loadMine().filter((p) => String(p.id) !== id)); videoDel(id); }
    card.remove();
  }
  // Reactions: tap the main button for a like, or hover/focus it and pick an emoji. Tapping your current reaction removes it.
  function paintReaction(btn, kind) {
    btn.dataset.kind = kind || ""; btn.setAttribute("aria-pressed", !!kind);
    $(".react__icon", btn).innerHTML = kind ? EMOJI[kind] : icon("heart");
    btn.lastElementChild.textContent = count(+btn.dataset.like + (kind ? 1 : 0));
  }
  async function react(btn, kind) {
    const prev = btn.dataset.kind || null, next = kind === prev ? null : kind;
    paintReaction(btn, next);
    if (!remote) return;
    try { await Api.setReaction(btn.closest(".post").dataset.id, next, user); } catch (e) { paintReaction(btn, prev); }
  }

  /* ---------- Post menu actions ---------- */
  const closeMenus = () => $$(".pmenu.is-open").forEach((m) => { m.classList.remove("is-open"); m.previousElementSibling.setAttribute("aria-expanded", "false"); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".pmenu-wrap")) closeMenus(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenus(); });

  function toast(text) {
    const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  const postUrl = (p) => location.href.split("#")[0] + "#post/" + encodeURIComponent(p.id || p.key);
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (x) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; }
  }
  function rerender(card, p) {
    const t = document.createElement("template"); t.innerHTML = postHTML(p).trim();
    card.replaceWith(t.content.firstElementChild); hydrateVideos(feed());
  }

  let pmSave = null;
  function openDialog({ title, text, options, value, onSave }) {
    $("#pm-title").textContent = title; pmSave = onSave;
    const ta = $("#pm-text"), box = $("#pm-options");
    ta.hidden = text === undefined; if (text !== undefined) ta.value = text;
    box.hidden = !options;
    if (options) box.innerHTML = options.map(([v, l, d]) => `<label class="radio"><input type="radio" name="pm" value="${v}" ${v === value ? "checked" : ""}><span><b>${l}</b><small>${d}</small></span></label>`).join("");
    $("#pm-error").hidden = true; $("#pm-dialog").showModal();
  }
  function setupPostDialog() {
    $("#pm-cancel").addEventListener("click", () => $("#pm-dialog").close());
    $("#pm-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = $("#pm-text").hidden ? ($("#pm-options input:checked") || {}).value : $("#pm-text").value.trim();
      const btn = $("#pm-save"); btn.disabled = true;
      try { await pmSave(val); $("#pm-dialog").close(); } catch (x) { $("#pm-error").textContent = x.message; $("#pm-error").hidden = false; }
      btn.disabled = false;
    });
  }

  async function change(card, p, fields) {
    await PostOps.update(p.id, fields, user); Object.assign(p, fields);
    if ("text" in fields) p.edited = true;
    if (fields.archived !== undefined) { card.remove(); toast(fields.archived ? "Moved to archive" : "Restored to your profile"); return; }
    rerender(card, p);
  }

  async function togglePostFlag(card, p, kind) {
    const key = String(p.id || p.key), set = postState[kind], on = !set.has(key);
    try { await PostOps.toggle(kind, key, on, user); } catch (x) { return alert("Could not update: " + x.message); }
    on ? set.add(key) : set.delete(key);
    toast(kind === "saved" ? (on ? "Saved" : "Removed from saved") : on ? "Notifications turned off for this post" : "Notifications turned on for this post");
    if (kind === "saved" && !on && location.hash === "#saved") return card.remove();
    rerender(card, p);
  }

  async function postAction(card, act) {
    const p = postCache.get(card.dataset.key);
    if (!p) return;
    if (act === "edit") return openDialog({ title: "Edit post", text: p.text || "", onSave: async (v) => {
      if (!v && !(p.image || p.imageUrl || p.video || p.videoUrl)) throw new Error("Write something, or keep the photo or video.");
      await change(card, p, { text: v }); } });
    if (act === "privacy") return openDialog({ title: "Who can see this post?", options: PRIVACY, value: p.privacy || "public", onSave: (v) => change(card, p, { privacy: v }) });
    if (act === "cpolicy") return openDialog({ title: "Who can comment on your post?", options: CPOLICY, value: p.commentPolicy || "everyone", onSave: (v) => change(card, p, { commentPolicy: v }) });
    if (act === "archive") { try { await change(card, p, { archived: !p.archived }); } catch (x) { alert("Could not update: " + x.message); } return; }
    if (act === "save") return togglePostFlag(card, p, "saved");
    if (act === "mute") return togglePostFlag(card, p, "muted");
    if (act === "delete") return deletePost(card);
    if (act === "copy") return toast((await copyText(postUrl(p))) ? "Link copied" : "Could not copy the link");
    if (act === "share") {
      if (navigator.share) { try { await navigator.share({ title: CONFIG.appName, text: (p.text || "").slice(0, 100), url: postUrl(p) }); } catch (x) {} return; }
      toast((await copyText(postUrl(p))) ? "Link copied" : "Could not copy the link");
    }
  }

  /* ---------- Saved, Archive and single post views ---------- */
  function listHeader(title, note) {
    hideViews(); token++; feed().innerHTML = ""; $("#more-btn").hidden = true;
    $("#list-view").hidden = false; $("#list-title").textContent = title; $("#list-note").textContent = note || ""; document.title = title + " | " + CONFIG.appName;
  }
  async function showList(title, note, load, empty) {
    listHeader(title, note);
    const mine = token;
    try {
      const items = await load();
      if (mine !== token) return;
      feed().insertAdjacentHTML("beforeend", items.map(postHTML).join(""));
      if (!items.length) message(empty);
      hydrateVideos(feed());
    } catch (e) { if (mine === token) message("Could not load: " + e.message); }
  }
  const showSaved = () => showList("Saved", "Posts and reels you saved. Only you can see this.", async () => {
    if (remote) return postState.saved.size ? Api.getMany([...postState.saved], user) : [];
    filter = {}; return localPosts().filter((p) => postState.saved.has(String(p.id || p.key)));
  }, "Nothing saved yet. Use the ⋯ menu on a post and choose Save.");
  const showPost = (id) => showList("Post", "", async () => {
    if (remote) return [await Api.get(id, user)];
    filter = {}; const p = localPosts().find((x) => String(x.id || x.key) === id);
    if (!p) throw new Error("This post is not available."); return [p];
  }, "This post is not available.");
  function showArchive() { listHeader("Archive", "Only you can see archived posts. Use ⋯ then Restore to bring one back."); resetFeed({ archived: true, authorId: remote ? user.id : "me" }); }

  /* ---------- Comments ---------- */
  const commentHTML = (c) => `
    <div class="comment" data-cid="${c.id}">
      <img class="avatar avatar--sm" src="${c.avatarUrl || initialsUri(c.authorName)}" alt="">
      <div class="comment__body"><a href="#u/${encodeURIComponent(c.authorId)}"><b>${esc(c.authorName)}</b></a><time>${esc(timeAgo(c.ts))}</time>
        <p>${esc(c.text)}</p>${c.mine ? `<button class="link" data-del-comment>Delete</button>` : ""}</div>
    </div>`;
  const localComments = (key) => (allComments()[key] || []).map((c) => ({ ...c, authorId: "me", authorName: user.name, avatarUrl: myFace(), mine: true }));
  const setCommentCount = (card, delta) => {
    const el = $("[data-ccount]", card); el.dataset.n = (+(el.dataset.n ?? card.dataset.cn ?? 0)) + delta; el.textContent = count(+el.dataset.n);
  };

  async function toggleComments(card, btn) {
    const box = $(".comments", card), open = box.hidden;
    box.hidden = !open; btn.setAttribute("aria-expanded", open);
    if (!open || card.dataset.loaded) { if (open) $("input", box).focus(); return; }
    const list = $(".comments__list", box);
    list.textContent = "Loading…";
    try {
      const items = remote ? await Api.comments(card.dataset.id, user) : localComments(card.dataset.key);
      list.innerHTML = items.map(commentHTML).join("") || `<p class="comments__empty">No comments yet. Be the first.</p>`;
      card.dataset.loaded = "1";
      $("[data-ccount]", card).dataset.n = items.length; $("[data-ccount]", card).textContent = count(items.length);
      $("input", box).focus();
    } catch (e) { list.textContent = "Could not load comments: " + e.message; }
  }

  async function addComment(card, form) {
    const input = form.c, text = input.value.trim();
    if (!text) return;
    form.querySelector("button").disabled = true;
    try {
      let c;
      if (remote) c = await Api.addComment(card.dataset.id, text, user);
      else {
        const all = allComments(), key = card.dataset.key;
        (all[key] = all[key] || []).push({ id: Date.now(), text, ts: Date.now() });
        lset("sb_comments", all);
        c = localComments(key).pop();
      }
      const list = $(".comments__list", card);
      const empty = $(".comments__empty", list); if (empty) empty.remove();
      list.insertAdjacentHTML("beforeend", commentHTML(c));
      input.value = ""; setCommentCount(card, 1);
    } catch (e) { alert("Could not comment: " + e.message); }
    form.querySelector("button").disabled = false;
  }

  async function deleteComment(card, row) {
    const id = row.dataset.cid;
    try {
      if (remote) await Api.removeComment(id);
      else { const all = allComments(), key = card.dataset.key; all[key] = (all[key] || []).filter((c) => String(c.id) !== id); lset("sb_comments", all); }
      row.remove(); setCommentCount(card, -1);
    } catch (e) { alert("Could not delete: " + e.message); }
  }

  function setupPosts() {
    $("#more-btn").addEventListener("click", showMorePosts);
    feed().addEventListener("click", (e) => {
      const card = e.target.closest(".post");
      if (!card) return;
      const mb = e.target.closest("[data-menu]");
      if (mb) { const open = !$(".pmenu", card).classList.contains("is-open"); closeMenus(); $(".pmenu", card).classList.toggle("is-open", open); mb.setAttribute("aria-expanded", open); return; }
      const pm = e.target.closest("[data-pm]");
      if (pm) { closeMenus(); return postAction(card, pm.dataset.pm); }
      if (e.target.closest("[data-delete]")) return deletePost(card);
      const pick = e.target.closest("[data-react]");
      if (pick) return react($("[data-like]", pick.closest(".react")), pick.dataset.react);
      const like = e.target.closest("[data-like]");
      if (like) return react(like, like.dataset.kind || "like");
      if (e.target.closest("[data-toggle-comments]")) return toggleComments(card, e.target.closest("[data-toggle-comments]"));
      if (e.target.closest("[data-del-comment]")) return deleteComment(card, e.target.closest(".comment"));
    });
    feed().addEventListener("submit", (e) => { e.preventDefault(); addComment(e.target.closest(".post"), e.target); });
  }

  /* ---------- Photo helpers ---------- */
  function readPhoto(file, maxWidth = 900) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.8));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------- Composer (text + optional photo or video) ---------- */
  function setupComposer() {
    const input = $("#draft"), send = $("#post-btn"), fileInput = $("#photo-input");
    const preview = $("#preview"), error = $("#composer-error");
    let photoData = null, videoBlob = null;
    const refresh = () => (send.disabled = !input.value.trim() && !photoData && !videoBlob);
    const showError = (msg) => { error.textContent = msg || ""; error.hidden = !msg; };
    const clearMedia = () => {
      photoData = null; videoBlob = null; fileInput.value = ""; preview.hidden = true; $("#preview-img").hidden = true;
      const pv = $("#preview-video"); pv.hidden = true; pv.removeAttribute("src"); pv.load(); refresh();
    };
    input.addEventListener("input", refresh);
    $("#photo-btn").addEventListener("click", () => fileInput.click());
    $("#preview-remove").addEventListener("click", clearMedia);

    fileInput.addEventListener("change", async () => {
      const file = fileInput.files[0];
      if (!file) return;
      showError(""); clearMedia();
      try {
        if (file.type.startsWith("video/")) {
          if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error("Video is too large. Choose one under " + MAX_VIDEO_MB + " MB.");
          videoBlob = file; const pv = $("#preview-video"); pv.src = URL.createObjectURL(file); pv.hidden = false;
        } else { photoData = await readPhoto(file); $("#preview-img").src = photoData; $("#preview-img").hidden = false; }
        preview.hidden = false; refresh();
      } catch (e) { showError(e.message.startsWith("Video") ? e.message : "That file could not be read as an image or video."); clearMedia(); }
    });

    send.addEventListener("click", async () => {
      const text = input.value.trim();
      if (!text && !photoData && !videoBlob) return;
      send.disabled = true; send.textContent = "Posting…";
      try {
        let post;
        if (remote) { post = await Api.create({ text, photoData, videoBlob, groupId: currentGroup && currentGroup.id, pageId: pageCtx && pageCtx.id }, user); remotePosts.set(String(post.id), post); }
        else {
          post = { id: Date.now(), author: "me", ts: Date.now(), text, image: photoData, video: !!videoBlob, likes: 0, comments: 0, mine: true, group: currentGroup ? currentGroup.id : undefined,
            page: pageCtx ? pageCtx.id : undefined, pageName: pageCtx ? pageCtx.name : undefined };
          if (videoBlob) await videoPut(post.id, videoBlob);
          if (!saveMine([post, ...loadMine()])) { videoDel(post.id); throw new Error("Browser storage is full. Remove the photo or delete older posts."); }
        }
        const msg = $("#feed-msg"); if (msg) msg.remove();
        feed().insertAdjacentHTML("afterbegin", postHTML(post));
        hydrateVideos(feed());
        showError(""); input.value = ""; clearMedia();
      } catch (e) { showError(e.message); }
      send.textContent = "Post"; refresh();
    });
  }

  /* ---------- Groups ---------- */
  let currentGroup = null, pageCtx = null; // pageCtx: the page you are posting as (set by pages.js)
  function hideViews() {
    ["#profile", "#about", "#group", "#groups-view", "#list-view", "#friends-view", "#settings-view", "#pages-view", "#page", "#page-dash"].forEach((id) => ($(id).hidden = true));
    $("#stories").hidden = true; $("#composer").hidden = true; feed().hidden = false; currentGroup = null; pageCtx = null;
    $("#draft").placeholder = "What's on your mind?";
  }
  const plural = (n) => `${n} member${n === 1 ? "" : "s"}`;
  const groupItem = (g, withJoin) => `
    <div class="gitem"><a class="gitem__main" href="#g/${encodeURIComponent(g.id)}"><img class="gitem__icon" src="${initialsUri(g.name)}" alt="">
      <div><b>${esc(g.name)}</b><p>${plural(g.members)}</p></div></a>
      ${withJoin ? `<button class="btn btn--primary" data-join="${esc(g.id)}">Join</button>` : ""}</div>`;

  async function showGroups() {
    hideViews(); token++; feed().innerHTML = ""; feed().hidden = true; $("#more-btn").hidden = true;
    $("#groups-view").hidden = false; document.title = "Groups | " + CONFIG.appName;
    try {
      const all = await Groups.list(user), mine = all.filter((g) => g.joined), other = all.filter((g) => !g.joined);
      $("#g-mine").innerHTML = mine.map((g) => groupItem(g, false)).join("") || `<p class="comments__empty">You have not joined any groups yet.</p>`;
      $("#g-discover").innerHTML = other.map((g) => groupItem(g, true)).join("") || `<p class="comments__empty">No other groups to discover.</p>`;
    } catch (e) { $("#g-mine").textContent = "Could not load groups: " + e.message; $("#g-discover").textContent = ""; }
  }

  function renderGroup() {
    const g = currentGroup;
    $("#g-icon").src = initialsUri(g.name); $("#g-name").textContent = g.name;
    $("#g-desc").textContent = g.description || "No description yet."; $("#g-members").textContent = plural(g.members);
    const b = $("#g-join"); b.textContent = g.joined ? "Leave group" : "Join group"; b.dataset.act = g.joined ? "leave" : "join";
    b.className = "btn " + (g.joined ? "btn--ghost" : "btn--primary");
    $("#g-delete").hidden = !g.owner;
    $("#composer").hidden = !g.joined; $("#draft").placeholder = "Share something with the group…";
  }

  async function showGroup(id) {
    hideViews();
    try { currentGroup = await Groups.get(id, user); }
    catch (e) { token++; feed().innerHTML = ""; message(e.message); return; }
    renderGroup(); $("#group").hidden = false; document.title = currentGroup.name + " | " + CONFIG.appName;
    resetFeed({ groupId: currentGroup.id }); scrollTo({ top: 0 });
  }

  function setupGroups() {
    $("#g-join").addEventListener("click", async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await Groups[b.dataset.act](currentGroup.id, user); currentGroup = await Groups.get(currentGroup.id, user); renderGroup(); }
      catch (x) { alert(x.message); }
      b.disabled = false;
    });
    $("#g-delete").addEventListener("click", async () => {
      if (!confirm("Delete this group and all its posts?")) return;
      try { await Groups.remove(currentGroup.id, user); location.hash = "#groups"; } catch (x) { alert(x.message); }
    });
    $("#groups-view").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-join]");
      if (!b) return;
      b.disabled = true;
      try { await Groups.join(b.dataset.join, user); } catch (x) { alert(x.message); }
      showGroups();
    });

    const dlg = $("#group-dialog"), err = $("#gf-error");
    $("#g-create-btn").addEventListener("click", () => { $("#gf-name").value = ""; $("#gf-desc").value = ""; err.hidden = true; dlg.showModal(); $("#gf-name").focus(); });
    $("#gf-cancel").addEventListener("click", () => dlg.close());
    $("#group-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = $("#gf-name").value.trim(), description = $("#gf-desc").value.trim();
      if (name.length < 2) { err.textContent = "Give the group a name (at least 2 letters)."; err.hidden = false; return $("#gf-name").focus(); }
      const save = $("#gf-save"); save.disabled = true; err.hidden = true;
      try { const g = await Groups.create({ name, description }, user); dlg.close(); location.hash = "#g/" + encodeURIComponent(g.id); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
      save.disabled = false;
    });
  }

  /* ---------- Profile ---------- */
  let currentProfile = null, currentTab = "posts";

  async function getProfile(id) {
    if (remote) return Api.profile(isMe(id) ? user.id : id, user);
    if (id === "me") {
      const lp = localProfile();
      return { id: "me", name: user.name, avatar: lp.avatar || avatar("me"), cover: lp.cover || "", bio: lp.bio || "", work: lp.work || "", education: lp.education || "",
        location: lp.location || "", joined: lp.joined || Date.now(), postCount: localPosts().filter((p) => p.author === "me").length, isMe: true };
    }
    const P = PEOPLE[id];
    if (!P) throw new Error("This profile does not exist.");
    return { id, name: P.name, avatar: avatar(id), cover: "", bio: P.bio || "", work: P.work || "", education: P.education || "", location: P.location || "",
      joined: Date.parse("2022-01-01"), postCount: STATIC.filter((p) => p.author === id).length, isMe: false };
  }

  function renderProfile(p) {
    $("#p-name").textContent = p.name;
    $("#p-bio").textContent = p.bio || (p.isMe ? "Add a short bio with Edit profile." : "");
    $("#p-avatar").src = p.avatar || initialsUri(p.name);
    $("#p-cover").style.backgroundImage = p.cover ? `url("${p.cover}")` : "";
    $("#p-posts").textContent = p.postCount;
    $("#p-joined").textContent = monthYear(p.joined);
    $("#p-edit").hidden = !p.isMe;
    const hasAvatar = remote ? !!p.avatar : !!localProfile().avatar;
    const steps = [hasAvatar, p.cover, p.bio, p.work, p.education, p.location];
    const pct = Math.round((steps.filter(Boolean).length / steps.length) * 100);
    $("#p-complete").hidden = !p.isMe || pct === 100;
    $("#p-complete-text").textContent = `Profile ${pct}% complete. Add your photo, cover and details.`;
    $("#p-complete-bar").style.width = pct + "%";
    const row = (label, v) => `<dt>${label}</dt><dd>${v ? esc(v) : `<span class="muted">${p.isMe ? "Add in Edit profile" : "Not shared"}</span>`}</dd>`;
    $("#about-list").innerHTML = row("Bio", p.bio) + row("Work", p.work) + row("Education", p.education) + row("Lives in", p.location) + `<dt>Joined</dt><dd>${esc(monthYear(p.joined))}</dd>`;
  }

  function showTab(tab) {
    currentTab = tab;
    $$("#profile .ptabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
    $("#about").hidden = tab !== "about";
    $("#composer").hidden = !(currentProfile.isMe && tab === "posts");
    feed().hidden = $("#more-btn").hidden = tab === "about";
    if (tab === "about") { token++; return; }
    const authorId = remote ? (isMe(currentProfile.id) ? user.id : currentProfile.id) : currentProfile.id;
    resetFeed({ authorId, photosOnly: tab === "photos", videoOnly: tab === "reels" });
  }

  async function showProfile(id) {
    hideViews();
    try { currentProfile = await getProfile(id); }
    catch (e) { $("#profile").hidden = true; token++; feed().innerHTML = ""; message(e.message); return; }
    $("#profile").hidden = false; renderProfile(currentProfile);
    document.title = currentProfile.name + " | " + CONFIG.appName;
    refreshSocial();
    showTab("posts");
    scrollTo({ top: 0 });
  }

  function showHome() {
    hideViews();
    $("#stories").hidden = false; $("#composer").hidden = false; $("#draft").placeholder = "What's on your mind?";
    document.title = CONFIG.appName;
    resetFeed({});
  }

  function route() {
    const h = location.hash, u = h.match(/^#u\/(.+)$/), g = h.match(/^#g\/(.+)$/);
    const area = h.startsWith("#friends") ? "friends" : h.startsWith("#g") ? "groups" : h.startsWith("#p/") || h === "#pages" ? "pages" : u ? "profile" : "home";
    $$(".bottomnav a").forEach((a) => a.setAttribute("aria-current", a.dataset.nav === area ? "page" : "false")); // highlight the bottom bar
    scrollTo({ top: 0 });
    if (u) showProfile(decodeURIComponent(u[1]));
    else if (g) showGroup(decodeURIComponent(g[1]));
    else if (h === "#groups") showGroups();
    else if (h === "#saved") showSaved();
    else if (h === "#archive") showArchive();
    else if (h.startsWith("#post/")) showPost(decodeURIComponent(h.slice(6)));
    else if (!(SB.routeHandlers || []).some((fn) => fn(h))) showHome(); // friends, settings, pages (account.js, pages.js)
  }

  function setupProfile() {
    $$("#profile .ptabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
    addEventListener("hashchange", route);

    const dlg = $("#edit-dialog"), err = $("#e-error");
    let avatarData = null, coverData = null;
    const pick = (btnId, inputId, which) => {
      $(btnId).addEventListener("click", () => $(inputId).click());
      $(inputId).addEventListener("change", async (e) => {
        if (!e.target.files[0]) return;
        try {
          const data = await readPhoto(e.target.files[0], which === "avatar" ? 320 : 1200);
          if (which === "avatar") avatarData = data; else coverData = data;
          $(btnId).classList.add("is-set"); $(btnId + " span").textContent = (which === "avatar" ? "Profile photo" : "Cover photo") + " selected";
        } catch (x) { err.textContent = "That file could not be read as an image."; err.hidden = false; }
      });
    };
    pick("#e-avatar-btn", "#e-avatar", "avatar"); pick("#e-cover-btn", "#e-cover", "cover");

    $("#p-edit").addEventListener("click", () => {
      const p = currentProfile;
      $("#e-name").value = p.name; $("#e-bio").value = p.bio; $("#e-work").value = p.work; $("#e-education").value = p.education; $("#e-location").value = p.location;
      avatarData = coverData = null; err.hidden = true;
      $$("#edit-dialog .dialog__files .btn").forEach((b) => b.classList.remove("is-set"));
      $("#e-avatar-btn span").textContent = "Profile photo"; $("#e-cover-btn span").textContent = "Cover photo";
      dlg.showModal();
    });
    $("#e-cancel").addEventListener("click", () => dlg.close());

    $("#edit-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = { name: $("#e-name").value.trim(), bio: $("#e-bio").value.trim(), work: $("#e-work").value.trim(), education: $("#e-education").value.trim(), location: $("#e-location").value.trim(), avatarData, coverData };
      if (!f.name) { err.textContent = "Name is required."; err.hidden = false; return $("#e-name").focus(); }
      const save = $("#e-save"); save.disabled = true; save.textContent = "Saving…"; err.hidden = true;
      try {
        if (remote) await Api.updateProfile(f, user);
        else {
          const lp = localProfile();
          const ok = lset(profileKey(), { ...lp, name: f.name, bio: f.bio, work: f.work, education: f.education, location: f.location,
            avatar: f.avatarData || lp.avatar || "", cover: f.coverData || lp.cover || "" });
          if (!ok) throw new Error("Browser storage is full. Try a smaller photo.");
        }
        await loadMyProfile(); refreshMe(); dlg.close(); showProfile("me");
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      save.disabled = false; save.textContent = "Save";
    });
  }

  /* ---------- Friends, follow, followers ---------- */
  async function refreshSocial() {
    const p = currentProfile, box = $("#p-social"), actions = $("#p-actions");
    actions.hidden = true; box.hidden = true;
    try {
      const [counts, rel] = await Promise.all([Social.counts(p.id, user), p.isMe ? null : Social.relation(p.id, user)]);
      if (p !== currentProfile) return; // moved to another profile meanwhile
      if (counts) { box.innerHTML = `<b>${counts.friends}</b> friends · <b>${counts.followers}</b> followers · <b>${counts.following}</b> following`; box.hidden = false; }
      if (!rel) return;
      const labels = { none: ["Add friend", "requestFriend", true], sent: ["Cancel request", "cancel", false], received: ["Accept request", "accept", true], friends: ["Unfriend", "unfriend", false] };
      const [label, act, primary] = labels[rel.status];
      const f = $("#p-friend"); f.textContent = label; f.dataset.act = act; f.className = "btn " + (primary ? "btn--primary" : "btn--ghost");
      $("#p-decline").hidden = rel.status !== "received";
      const fo = $("#p-follow"); fo.textContent = rel.following ? "Following" : "Follow"; fo.dataset.act = rel.following ? "unfollow" : "follow";
      fo.className = "btn " + (rel.following ? "btn--ghost" : "btn--primary");
      actions.hidden = false;
    } catch (e) { /* social tables not set up yet: keep the buttons hidden */ }
  }

  function setupSocial() {
    $("#p-actions").addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      if (b.dataset.act === "message") return SB.openChat({ id: currentProfile.id, name: currentProfile.name, avatarUrl: currentProfile.avatar });
      if (b.dataset.act === "unfriend" && !confirm("Remove this friend?")) return;
      b.disabled = true;
      try { await Social[b.dataset.act](currentProfile.id, user); } catch (x) { alert(x.message); }
      b.disabled = false; refreshSocial(); loadNotifications();
    });
  }

  /* ---------- Notifications ---------- */
  let notes = [];
  const seenKey = () => "sb_notif_seen_" + user.email;
  const noteText = (n) => ({ request: "sent you a friend request", follower: "started following you", comment: "commented on your post: " + (n.text || "") })[n.type];

  function renderNotifications() {
    const seen = +localStorage.getItem(seenKey()) || 0;
    const unseen = notes.filter((n) => n.ts > seen);
    const badge = $("#notif-badge"); badge.hidden = !unseen.length; badge.textContent = unseen.length > 9 ? "9+" : unseen.length;
    $("#notif-list").innerHTML = notes.length ? notes.map((n) => `
      <div class="note ${n.ts > seen ? "is-new" : ""}">
        <a href="#u/${encodeURIComponent(n.actorId)}"><img class="avatar avatar--sm" src="${n.avatarUrl || initialsUri(n.name)}" alt=""></a>
        <div><p><a href="#u/${encodeURIComponent(n.actorId)}"><b>${esc(n.name)}</b></a> ${esc(noteText(n))}</p><time>${esc(timeAgo(n.ts))}</time>
          ${n.type === "request" ? `<div class="note__actions"><button class="btn btn--primary" data-note="accept" data-actor="${esc(n.actorId)}">Accept</button><button class="btn btn--ghost" data-note="decline" data-actor="${esc(n.actorId)}">Decline</button></div>` : ""}</div>
      </div>`).join("") : `<p class="comments__empty" style="padding:10px">No notifications yet.</p>`;
  }

  async function loadNotifications() {
    try { notes = await Social.notifications(user); } catch (e) { notes = []; }
    renderNotifications();
  }

  function setupNotifications() {
    const btn = $("#notif-btn"), panel = $("#notif-panel");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = panel.classList.toggle("is-open"); btn.setAttribute("aria-expanded", open);
      if (open) { localStorage.setItem(seenKey(), Date.now()); $("#notif-badge").hidden = true; }
      else renderNotifications();
    });
    document.addEventListener("click", (e) => { if (!panel.contains(e.target)) { panel.classList.remove("is-open"); btn.setAttribute("aria-expanded", "false"); } });
    panel.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-note]");
      if (!b) return;
      b.disabled = true;
      try { await Social[b.dataset.note](b.dataset.actor, user); } catch (x) { alert(x.message); }
      await loadNotifications();
      if (currentProfile && String(currentProfile.id) === b.dataset.actor) refreshSocial();
    });
    loadNotifications(); setInterval(loadNotifications, 60000);
  }

  /* ---------- Sidebars ---------- */
  function renderSidebars() {
    $("#shortcuts").innerHTML = SHORTCUTS.map((s) => `<a class="shortcut" href="#"><img src="${IMG}shortcuts/${s.img}.webp" alt="">${esc(s.name)}</a>`).join("");
    $("#events").innerHTML = EVENTS.map((e) => `
      <div class="event"><div class="event__date"><b>${esc(e.day)}</b><span>${esc(e.month)}</span></div>
        <div><b>${esc(e.title)}</b><p>${esc(e.place)}</p></div></div>`).join("");
    $("#contacts").innerHTML = CONTACTS.map((id) => `<a class="contact" href="#u/${id}"><span class="contact__dot">${avatarImg(id, "avatar--sm")}</span>${esc(PEOPLE[id].name)}</a>`).join("");
  }

  function setupToTop() {
    const btn = $("#to-top");
    addEventListener("scroll", () => btn.classList.toggle("is-visible", scrollY > 600), { passive: true });
    btn.addEventListener("click", () => scrollTo({ top: 0 }));
  }

  // Hooks used by pages.js and account.js
  Object.assign((window.SB = window.SB || {}), {
    enter(keepFeed) { hideViews(); token++; feed().innerHTML = ""; feed().hidden = !keepFeed; $("#more-btn").hidden = true; },
    resetFeed, message,
    setPage: (p) => { pageCtx = p; },
    showComposer(show, placeholder) { $("#composer").hidden = !show; if (placeholder) $("#draft").placeholder = placeholder; },
    feedVisible(show) { token++; feed().hidden = !show; if (!show) $("#more-btn").hidden = true; },
  });

  /* ---------- Start ---------- */
  document.addEventListener("DOMContentLoaded", async () => {
    await Auth.ready;
    if (Auth.error) { feed().innerHTML = `<p class="card empty">${esc(Auth.error.message)}</p>`; $("#more-btn").hidden = true; return; }
    user = Auth.currentUser();
    if (!user) { location.replace("login.html"); return; }
    await loadMyProfile();
    try { postState = await PostOps.state(user); } catch (e) {} // saved and muted lists
    setupMenu(); refreshMe(); renderSidebars(); setupPosts(); setupComposer(); setupPostDialog(); setupProfile(); setupGroups(); setupSocial(); setupNotifications(); setupToTop();
    route();
  });
})();
