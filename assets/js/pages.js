/* pages.js - Pages (like business or community pages): create, follow, post as the page, and a dashboard for the owner.
   Works in both modes: local demo (2 sample pages) and Supabase. Plugs into app.js through SB.routeHandlers.
   A page looks like: { id, name, category, description, followers, following, owner }. */
const Pages = (() => {
  const remote = Auth.remote;
  const db = () => Auth.client;
  const fail = (er) => { if (er) throw new Error(er.message || "Something went wrong. Try again."); };

  /* ---------- Local demo mode ---------- */
  const SEEDS = [
    { id: "pg1", name: "Socialbook News", category: "Media", description: "Updates and tips from the Socialbook team.", base: 1200 },
    { id: "pg2", name: "Web Design Daily", category: "Education", description: "Daily inspiration for web designers.", base: 860 },
  ];
  const KEY = (me) => "sb_pages_" + me.email;
  const load = (me) => {
    try { const s = JSON.parse(localStorage.getItem(KEY(me))); if (s) return s; } catch (x) {}
    return { pages: SEEDS.map((p) => ({ ...p, owner: false })), following: [] };
  };
  const save = (me, s) => { try { localStorage.setItem(KEY(me), JSON.stringify(s)); } catch (x) {} };
  const shape = (p, s) => ({ id: p.id, name: p.name, category: p.category, description: p.description, owner: p.owner,
    following: s.following.includes(p.id), followers: p.base + (s.following.includes(p.id) ? 1 : 0) });
  const edit = (fn) => async (id, me) => { const s = load(me); fn(s, id, me); save(me, s); };
  const readJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (x) { return d; } };

  const local = {
    async list(me) { const s = load(me); return s.pages.map((p) => shape(p, s)); },
    async get(id, me) {
      const s = load(me), p = s.pages.find((x) => x.id === id);
      if (!p) throw new Error("This page does not exist.");
      return shape(p, s);
    },
    async create(f, me) { const s = load(me), p = { id: "u" + Date.now(), ...f, base: 0, owner: true }; s.pages.unshift(p); save(me, s); return shape(p, s); },
    async update(id, f, me) { const s = load(me), p = s.pages.find((x) => x.id === id); Object.assign(p, f); save(me, s); return shape(p, s); },
    follow: edit((s, id) => { if (!s.following.includes(id)) s.following.push(id); }),
    unfollow: edit((s, id) => { s.following = s.following.filter((x) => x !== id); }),
    remove: edit((s, id, me) => {
      s.pages = s.pages.filter((p) => p.id !== id); s.following = s.following.filter((x) => x !== id);
      const k = "sb_posts_" + me.email; localStorage.setItem(k, JSON.stringify(readJson(k, []).filter((p) => p.page !== id)));
    }),
    async stats(id, me) {
      const s = load(me), p = s.pages.find((x) => x.id === id), comments = readJson("sb_comments", {});
      const posts = readJson("sb_posts_" + me.email, []).filter((x) => x.page === id);
      const recent = posts.slice(0, 20).map((x) => ({ id: x.id, text: x.text, ts: x.ts, reactions: null, comments: (comments[x.id] || []).length })); // reactions are not saved in demo mode
      return { followers: p.base, posts: posts.length, reactions: null, comments: recent.reduce((n, r) => n + r.comments, 0), recent };
    },
  };

  /* ---------- Supabase mode ---------- */
  const FIELDS = "id, name, category, description, owner, page_follows(count)";
  const toPage = (r, me, following) => ({ id: r.id, name: r.name, category: r.category, description: r.description || "", owner: r.owner === me.id, following,
    followers: (r.page_follows && r.page_follows[0] && r.page_follows[0].count) || 0 });
  const count = (r, k) => (r[k] && r[k][0] && r[k][0].count) || 0;

  const cloud = {
    async list(me) {
      const [p, f] = await Promise.all([db().from("pages").select(FIELDS).order("created_at", { ascending: false }).limit(100),
        db().from("page_follows").select("page_id").eq("user_id", me.id)]);
      fail(p.error); fail(f.error);
      const mine = new Set(f.data.map((x) => x.page_id));
      return p.data.map((r) => toPage(r, me, mine.has(r.id)));
    },
    async get(id, me) {
      const [p, f] = await Promise.all([db().from("pages").select(FIELDS).eq("id", id).single(),
        db().from("page_follows").select("page_id").eq("page_id", id).eq("user_id", me.id)]);
      if (p.error) throw new Error("This page does not exist.");
      fail(f.error);
      return toPage(p.data, me, f.data.length > 0);
    },
    async create(f, me) {
      const { data, error } = await db().from("pages").insert(f).select(FIELDS).single();
      fail(error);
      return toPage(data, me, false);
    },
    async update(id, f, me) {
      const { data, error } = await db().from("pages").update(f).eq("id", id).select(FIELDS).single();
      fail(error);
      return toPage(data, me, false);
    },
    async follow(id) { fail((await db().from("page_follows").insert({ page_id: id })).error); },
    async unfollow(id, me) { fail((await db().from("page_follows").delete().eq("page_id", id).eq("user_id", me.id)).error); },
    async remove(id) { fail((await db().from("pages").delete().eq("id", id)).error); },
    async stats(id) {
      const [f, n, p] = await Promise.all([
        db().from("page_follows").select("*", { count: "exact", head: true }).eq("page_id", id),
        db().from("posts").select("*", { count: "exact", head: true }).eq("page_id", id),
        db().from("posts").select("id, text, created_at, likes(count), comments(count)").eq("page_id", id).order("created_at", { ascending: false }).limit(20),
      ]);
      [f, n, p].forEach((r) => fail(r.error));
      const recent = p.data.map((r) => ({ id: r.id, text: r.text, ts: new Date(r.created_at).getTime(), reactions: count(r, "likes"), comments: count(r, "comments") }));
      return { followers: f.count || 0, posts: n.count || 0, reactions: recent.reduce((t, r) => t + r.reactions, 0), comments: recent.reduce((t, r) => t + r.comments, 0), recent };
    },
  };
  return remote ? cloud : local;
})();

/* ---------- Pages interface ---------- */
(() => {
  window.SB = window.SB || {};
  const $ = (s) => document.querySelector(s);
  const me = () => Auth.currentUser();
  const e = (s) => SB.esc(s);
  const CATEGORIES = ["Business", "Brand or product", "Community", "Education", "Media", "Public figure", "Other"];
  let page = null, editing = false;

  (SB.routeHandlers = SB.routeHandlers || []).push((hash) => {
    if (hash === "#pages") { SB.enter(); showPages(); return true; }
    const m = hash.match(/^#p\/(.+)$/);
    if (m) { SB.enter(true); showPage(decodeURIComponent(m[1])); return true; }
    return false;
  });

  const followers = (n) => `${n} follower${n === 1 ? "" : "s"}`;
  const item = (p, withFollow) => `
    <div class="gitem"><a class="gitem__main" href="#p/${encodeURIComponent(p.id)}"><img class="gitem__icon" src="${SB.initialsUri(p.name)}" alt="">
      <div><b>${e(p.name)}</b><p>${e(p.category)} · ${followers(p.followers)}</p></div></a>
      ${withFollow ? `<button class="btn btn--primary" data-follow="${e(p.id)}">Follow</button>` : ""}</div>`;

  async function showPages() {
    $("#pages-view").hidden = false; document.title = "Pages | " + CONFIG.appName;
    try {
      const all = await Pages.list(me()), mine = all.filter((p) => p.owner), other = all.filter((p) => !p.owner);
      $("#pg-mine").innerHTML = mine.map((p) => item(p, false)).join("") || `<p class="comments__empty">You have not created a page yet.</p>`;
      $("#pg-discover").innerHTML = other.map((p) => item(p, !p.following)).join("") || `<p class="comments__empty">No pages to discover yet.</p>`;
    } catch (x) { $("#pg-mine").textContent = "Could not load pages: " + x.message; $("#pg-discover").textContent = ""; }
  }

  function renderPage() {
    $("#pg-icon").src = SB.initialsUri(page.name); $("#pg-name").textContent = page.name;
    $("#pg-desc").textContent = page.description || "No description yet.";
    $("#pg-meta").textContent = `${page.category} · ${followers(page.followers)}`;
    const f = $("#pg-follow"); f.hidden = page.owner; f.textContent = page.following ? "Following" : "Follow";
    f.className = "btn " + (page.following ? "btn--ghost" : "btn--primary"); f.dataset.act = page.following ? "unfollow" : "follow";
    $("#pg-edit").hidden = $("#pg-delete").hidden = !page.owner;
    $("#pg-tabs").hidden = !page.owner;
  }

  function tab(t) {
    document.querySelectorAll("#pg-tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
    $("#page-dash").hidden = t !== "dashboard";
    if (t === "dashboard") { SB.feedVisible(false); SB.setPage(null); SB.showComposer(false); loadDash(); return; }
    SB.feedVisible(true); SB.setPage(page.owner ? page : null); SB.showComposer(page.owner, `Post as ${page.name}…`);
    SB.resetFeed({ pageId: page.id });
  }

  async function showPage(id) {
    try { page = await Pages.get(id, me()); } catch (x) { SB.message(x.message); return; }
    renderPage(); $("#page").hidden = false; document.title = page.name + " | " + CONFIG.appName;
    tab("posts"); scrollTo({ top: 0 });
  }

  async function loadDash() {
    const st = $("#pd-stats"), id = page.id;
    st.textContent = "Loading…";
    try {
      const d = await Pages.stats(id, me());
      if (!page || page.id !== id) return;
      const v = (n) => (n === null ? "—" : n);
      st.innerHTML = [["Followers", d.followers], ["Posts", d.posts], ["Reactions", d.reactions], ["Comments", d.comments]].map(([l, n]) => `<div class="stat"><b>${v(n)}</b>${l}</div>`).join("");
      $("#pd-note").textContent = d.reactions === null ? "Reactions are not saved in demo mode." : "Reactions and comments count the last 20 posts.";
      $("#pd-recent").innerHTML = d.recent.map((r) => `<div class="drow"><span>${e(r.text || "Photo or video post")}</span><span>👍 ${v(r.reactions)}</span><span>💬 ${r.comments}</span><time>${e(SB.timeAgo(r.ts))}</time></div>`).join("")
        || `<p class="comments__empty">No posts yet. Post as this page to see numbers here.</p>`;
    } catch (x) { st.textContent = "Could not load the dashboard: " + x.message; }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const sel = $("#pf-cat"); sel.innerHTML = CATEGORIES.map((c) => `<option>${c}</option>`).join("");
    const dlg = $("#page-dialog"), err = $("#pf-error");
    const openDialog = (p) => {
      editing = !!p; $("#page-title").textContent = p ? "Edit page" : "Create page"; $("#pf-save").textContent = p ? "Save" : "Create";
      $("#pf-name").value = p ? p.name : ""; $("#pf-desc").value = p ? p.description : ""; sel.value = p && CATEGORIES.includes(p.category) ? p.category : "Business";
      err.hidden = true; dlg.showModal(); $("#pf-name").focus();
    };
    $("#pg-create-btn").addEventListener("click", () => openDialog(null));
    $("#pg-edit").addEventListener("click", () => openDialog(page));
    $("#pf-cancel").addEventListener("click", () => dlg.close());

    $("#page-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = { name: $("#pf-name").value.trim(), category: sel.value, description: $("#pf-desc").value.trim() };
      if (f.name.length < 2) { err.textContent = "Give the page a name (at least 2 letters)."; err.hidden = false; return $("#pf-name").focus(); }
      const save = $("#pf-save"); save.disabled = true; err.hidden = true;
      try {
        if (editing) { const old = page; page = await Pages.update(page.id, f, me()); page.following = old.following; page.followers = old.followers; renderPage(); dlg.close(); }
        else { const p = await Pages.create(f, me()); dlg.close(); location.hash = "#p/" + encodeURIComponent(p.id); }
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      save.disabled = false;
    });

    $("#pg-follow").addEventListener("click", async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try { await Pages[b.dataset.act](page.id, me()); page = await Pages.get(page.id, me()); renderPage(); } catch (x) { alert(x.message); }
      b.disabled = false;
    });
    $("#pg-delete").addEventListener("click", async () => {
      if (!confirm("Delete this page and all its posts?")) return;
      try { await Pages.remove(page.id, me()); location.hash = "#pages"; } catch (x) { alert(x.message); }
    });
    $("#pg-tabs").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-tab]"); if (b) tab(b.dataset.tab); });
    $("#pages-view").addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-follow]");
      if (!b) return;
      b.disabled = true;
      try { await Pages.follow(b.dataset.follow, me()); } catch (x) { alert(x.message); }
      showPages();
    });
  });
})();
