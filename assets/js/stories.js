/* stories.js - Stories: add a photo story (lasts 24 hours), watch stories full screen, see who viewed yours.
   Works in both modes: local demo (browser storage, sample stories) and Supabase.
   A group looks like: { userId, name, avatarUrl, mine, items: [{ id, url, caption, ts, views, seen, path }] } */
const Stories = (() => {
  const remote = Auth.remote;
  const db = () => Auth.client;
  const fail = (e) => { if (e) throw new Error(e.message || "Something went wrong. Try again."); };
  const DAY = 24 * 3600 * 1000;

  const resize = (file, maxW = 1080) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image.")); };
    img.onload = () => {
      const k = Math.min(1, maxW / img.width), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process the image."))), "image/jpeg", 0.8);
    };
    img.src = url;
  });
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

  /* ---------- Local demo mode ---------- */
  const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (x) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (x) { return false; } };
  const MINE = (me) => "sb_stories_" + me.email, SEEN = (me) => "sb_story_seen_" + me.email, VIEWS = "sb_story_views";

  const local = {
    async list(me) {
      const seen = new Set(rd(SEEN(me), [])), views = rd(VIEWS, {}), groups = [];
      const mine = rd(MINE(me), []).filter((s) => Date.now() - s.ts < DAY);
      if (mine.length) {
        const prof = rd("sb_profile_" + me.email, {});
        groups.push({ userId: "me", name: prof.name || me.name || "You", avatarUrl: prof.avatar || avatar("me"), mine: true,
          items: mine.map((s) => ({ id: s.id, url: s.url, caption: s.caption, ts: s.ts, views: (views[s.id] || []).length, seen: true })) });
      }
      STORIES.forEach((s, i) => groups.push({ userId: s.who, name: PEOPLE[s.who].name, avatarUrl: avatar(s.who), mine: false,
        items: [{ id: "seed-" + s.who, url: IMG + "stories/" + s.bg + ".webp", caption: "", ts: Date.now() - (i + 1) * 3600000, seen: seen.has("seed-" + s.who) }] }));
      return groups;
    },
    async create({ file, caption }, me) {
      const url = await toDataUrl(await resize(file)), id = "l" + Date.now(), list = rd(MINE(me), []);
      list.push({ id, url, caption, ts: Date.now() });
      if (!wr(MINE(me), list)) throw new Error("Browser storage is full. Delete an older story first.");
      // Demo mode: a few sample people "view" your story so you can try the viewers list.
      const names = ["mark", "bill", "elon", "jeff", "rony"].sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 3));
      const views = rd(VIEWS, {}); views[id] = names.map((k, i) => ({ name: PEOPLE[k].name, avatarUrl: avatar(k), ts: Date.now() + (i + 1) * 60000 })); wr(VIEWS, views);
    },
    async view(id, me) { const seen = rd(SEEN(me), []); if (!seen.includes(id)) { seen.push(id); wr(SEEN(me), seen); } },
    async viewers(id) { return rd(VIEWS, {})[id] || []; },
    async remove(item, me) { wr(MINE(me), rd(MINE(me), []).filter((s) => s.id !== item.id)); const v = rd(VIEWS, {}); delete v[item.id]; wr(VIEWS, v); },
  };

  /* ---------- Supabase mode ---------- */
  const cloud = {
    async list(me) {
      const since = new Date(Date.now() - DAY).toISOString();
      const [s, v] = await Promise.all([
        db().from("stories").select("id, user_id, image_url, media_path, caption, created_at, profiles(name, avatar_url), story_views(count)").gt("created_at", since).order("created_at", { ascending: true }).limit(200),
        db().from("story_views").select("story_id").eq("viewer_id", me.id),
      ]);
      fail(s.error); fail(v.error);
      const seen = new Set(v.data.map((x) => x.story_id)), by = new Map();
      for (const r of s.data) {
        const mine = r.user_id === me.id;
        if (!by.has(r.user_id)) by.set(r.user_id, { userId: r.user_id, name: (r.profiles && r.profiles.name) || "Member", avatarUrl: r.profiles && r.profiles.avatar_url, mine, items: [] });
        by.get(r.user_id).items.push({ id: r.id, url: r.image_url, caption: r.caption, ts: new Date(r.created_at).getTime(), path: r.media_path,
          views: mine ? (r.story_views && r.story_views[0] && r.story_views[0].count) || 0 : null, seen: mine || seen.has(r.id) });
      }
      const groups = [...by.values()];
      groups.sort((a, b) => (b.mine - a.mine) || (b.items[b.items.length - 1].ts - a.items[a.items.length - 1].ts));
      return groups;
    },
    async create({ file, caption }, me) {
      const blob = await resize(file), path = `${me.id}/stories/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const up = await db().storage.from("media").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      fail(up.error);
      const url = db().storage.from("media").getPublicUrl(path).data.publicUrl;
      const { error } = await db().from("stories").insert({ image_url: url, media_path: path, caption });
      if (error) { await db().storage.from("media").remove([path]); fail(error); }
    },
    async view(id) { await db().from("story_views").insert({ story_id: id }); }, // a repeat view is ignored by the database
    async viewers(id) {
      const { data, error } = await db().from("story_views").select("created_at, profiles(name, avatar_url)").eq("story_id", id).order("created_at", { ascending: false });
      fail(error);
      return data.map((r) => ({ name: (r.profiles && r.profiles.name) || "Member", avatarUrl: r.profiles && r.profiles.avatar_url, ts: new Date(r.created_at).getTime() }));
    },
    async remove(item) {
      fail((await db().from("stories").delete().eq("id", item.id)).error);
      if (item.path) await db().storage.from("media").remove([item.path]);
    },
  };
  return remote ? cloud : local;
})();

/* ---------- Stories interface ---------- */
(() => {
  const $ = (s) => document.querySelector(s);
  const SECONDS = 5;
  const ico = (n) => `<svg class="icon"><use href="#i-${n}"/></svg>`;
  const safe = (u) => (/^\s*(javascript|vbscript|data:text)/i.test(u || "") ? "" : u || "");
  let me = null, groups = [], gi = 0, ii = 0, timer = null, startedAt = 0, remaining = SECONDS * 1000, root = null, pending = null;
  const E = (s) => SB.esc(s);
  const face = (g) => g.avatarUrl || SB.initialsUri(g.name);

  async function load() {
    try { groups = await Stories.list(me); } catch (x) { groups = []; }
    renderRow();
  }

  function renderRow() {
    const row = $("#stories");
    row.querySelectorAll(".story:not(.story--add)").forEach((n) => n.remove());
    row.insertAdjacentHTML("beforeend", groups.map((g, i) => {
      const last = g.items[g.items.length - 1];
      return `<button class="story ${g.items.some((x) => !x.seen) ? "is-unseen" : ""}" data-g="${i}" aria-label="${E(g.mine ? "Your story" : g.name + "'s story")}">
        <img class="story__bg" src="${E(safe(last.url))}" alt="" loading="lazy"><img class="story__avatar" src="${E(face(g))}" alt="">
        <span class="story__name">${g.mine ? "Your story" : E(g.name.split(" ")[0])}</span></button>`;
    }).join(""));
  }

  /* ----- Viewer ----- */
  function build() {
    root = document.createElement("div");
    root.className = "sv"; root.hidden = true;
    root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Story viewer");
    root.innerHTML = `<div class="sv__frame">
      <div class="sv__bars" id="sv-bars"></div>
      <header class="sv__head"><img class="avatar avatar--sm" id="sv-avatar" alt=""><b id="sv-name"></b><time id="sv-time"></time><span class="sv__spacer"></span>
        <button class="sv__btn" id="sv-views" hidden aria-label="Who viewed">${ico("eye")}<span id="sv-count">0</span></button>
        <button class="sv__btn" id="sv-delete" hidden aria-label="Delete story">${ico("trash")}</button>
        <button class="sv__btn" id="sv-close" aria-label="Close">${ico("close")}</button></header>
      <img class="sv__img" id="sv-img" alt="">
      <p class="sv__caption" id="sv-caption" hidden></p>
      <button class="sv__nav sv__prev" id="sv-prev" aria-label="Previous"></button><button class="sv__nav sv__next" id="sv-next" aria-label="Next"></button>
      <div class="sv__viewers" id="sv-viewers" hidden></div></div>`;
    document.body.appendChild(root);
    $("#sv-close").onclick = close; $("#sv-next").onclick = next; $("#sv-prev").onclick = prev;
    $("#sv-views").onclick = toggleViewers; $("#sv-delete").onclick = removeCurrent;
  }

  function run() { clearTimeout(timer); startedAt = Date.now(); timer = setTimeout(next, remaining); }
  function pause() { clearTimeout(timer); remaining -= Date.now() - startedAt; $("#sv-bars").classList.add("is-paused"); }
  function resume() { $("#sv-bars").classList.remove("is-paused"); run(); }

  function show() {
    const g = groups[gi], it = g.items[ii];
    $("#sv-img").src = safe(it.url); $("#sv-avatar").src = face(g); $("#sv-name").textContent = g.mine ? "Your story" : g.name; $("#sv-time").textContent = SB.timeAgo(it.ts);
    const cap = $("#sv-caption"); cap.textContent = it.caption || ""; cap.hidden = !it.caption;
    $("#sv-bars").className = "sv__bars";
    $("#sv-bars").innerHTML = g.items.map((_, k) => `<i class="${k < ii ? "is-done" : k === ii ? "is-active" : ""}"><b></b></i>`).join("");
    $("#sv-views").hidden = $("#sv-delete").hidden = !g.mine; $("#sv-count").textContent = it.views || 0;
    $("#sv-viewers").hidden = true;
    if (!g.mine && !it.seen) { it.seen = true; Stories.view(it.id, me).catch(() => {}); }
    remaining = SECONDS * 1000; run();
  }

  function open(g) {
    if (!root) build();
    gi = g; const first = groups[g].items.findIndex((x) => !x.seen); ii = first < 0 ? 0 : first;
    root.hidden = false; document.body.style.overflow = "hidden"; show(); $("#sv-close").focus();
  }
  function close() { clearTimeout(timer); root.hidden = true; document.body.style.overflow = ""; renderRow(); }
  function next() { if (ii < groups[gi].items.length - 1) { ii++; show(); } else if (gi < groups.length - 1) { gi++; ii = 0; show(); } else close(); }
  function prev() { if (ii > 0) { ii--; show(); } else if (gi > 0) { gi--; ii = 0; show(); } else show(); }

  async function toggleViewers() {
    const box = $("#sv-viewers");
    if (!box.hidden) { box.hidden = true; resume(); return; }
    pause(); box.hidden = false; box.textContent = "Loading…";
    try {
      const list = await Stories.viewers(groups[gi].items[ii].id, me);
      box.innerHTML = `<b>${list.length} view${list.length === 1 ? "" : "s"}</b>` + (list.map((v) => `<div class="gitem"><img class="avatar avatar--sm" src="${E(v.avatarUrl || SB.initialsUri(v.name))}" alt=""><div><b>${E(v.name)}</b><p>${E(SB.timeAgo(v.ts))}</p></div></div>`).join("") || `<p class="comments__empty">No views yet.</p>`);
    } catch (x) { box.textContent = "Could not load viewers: " + x.message; }
  }

  async function removeCurrent() {
    pause();
    if (!confirm("Delete this story?")) { resume(); return; }
    try { await Stories.remove(groups[gi].items[ii], me); } catch (x) { alert("Could not delete: " + x.message); resume(); return; }
    close(); load();
  }

  document.addEventListener("keydown", (e) => {
    if (!root || root.hidden) return;
    if (e.key === "Escape") close(); else if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") prev();
  });

  /* ----- Add a story ----- */
  document.addEventListener("DOMContentLoaded", async () => {
    await Auth.ready;
    me = Auth.currentUser();
    if (!me || !$("#story-add")) return;
    const file = $("#story-file"), dlg = $("#story-dialog"), err = $("#story-error");
    $("#story-add").addEventListener("click", () => file.click());
    file.addEventListener("change", () => {
      const f = file.files[0]; file.value = "";
      if (!f) return;
      if (!f.type.startsWith("image/")) return alert("Please choose an image.");
      pending = f; $("#story-preview").src = URL.createObjectURL(f); $("#story-caption").value = ""; err.hidden = true; dlg.showModal();
    });
    $("#story-cancel").addEventListener("click", () => dlg.close());
    $("#story-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = $("#story-save"); btn.disabled = true; btn.textContent = "Sharing…"; err.hidden = true;
      try { await Stories.create({ file: pending, caption: $("#story-caption").value.trim() }, me); dlg.close(); await load(); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
      btn.disabled = false; btn.textContent = "Share story";
    });
    $("#stories").addEventListener("click", (ev) => { const t = ev.target.closest("[data-g]"); if (t) open(+t.dataset.g); });
    load();
  });
})();
