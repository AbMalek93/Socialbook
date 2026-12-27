/* groups.js - Public groups: list, create, join, leave, delete.
   Works in both modes: local demo (browser storage, 3 sample groups) and Supabase.
   A group looks like: { id, name, description, members, joined, owner }. */
const Groups = (() => {
  const remote = Auth.remote;
  const db = () => Auth.client;
  const fail = (e) => { if (e) throw new Error(e.message || "Something went wrong. Try again."); };

  /* ---------- Local demo mode ---------- */
  const SEEDS = [
    { id: "g1", name: "Web developers", description: "Share tips, tools and projects.", base: 120 },
    { id: "g2", name: "Web design course", description: "Learn layout, color and typography together.", base: 80 },
    { id: "g3", name: "Full-stack development", description: "Frontend, backend and everything between.", base: 45 },
  ];
  const KEY = (me) => "sb_groups_" + me.email;
  const load = (me) => {
    try { const s = JSON.parse(localStorage.getItem(KEY(me))); if (s) return s; } catch (e) {}
    return { groups: SEEDS.map((g) => ({ ...g, owner: false })), joined: [] };
  };
  const save = (me, s) => { try { localStorage.setItem(KEY(me), JSON.stringify(s)); } catch (e) {} };
  const shape = (g, s) => ({ id: g.id, name: g.name, description: g.description, members: g.base + (s.joined.includes(g.id) ? 1 : 0), joined: s.joined.includes(g.id), owner: g.owner });
  const edit = (fn) => async (id, me) => { const s = load(me); fn(s, id, me); save(me, s); };

  const local = {
    async list(me) { const s = load(me); return s.groups.map((g) => shape(g, s)); },
    async get(id, me) {
      const s = load(me), g = s.groups.find((x) => x.id === id);
      if (!g) throw new Error("This group does not exist.");
      return shape(g, s);
    },
    async create({ name, description }, me) {
      const s = load(me), g = { id: "u" + Date.now(), name, description, base: 0, owner: true };
      s.groups.unshift(g); s.joined.push(g.id); save(me, s);
      return shape(g, s);
    },
    join: edit((s, id) => { if (!s.joined.includes(id)) s.joined.push(id); }),
    leave: edit((s, id) => { s.joined = s.joined.filter((x) => x !== id); }),
    remove: edit((s, id, me) => {
      s.groups = s.groups.filter((g) => g.id !== id); s.joined = s.joined.filter((x) => x !== id);
      try { const k = "sb_posts_" + me.email, posts = JSON.parse(localStorage.getItem(k)) || []; localStorage.setItem(k, JSON.stringify(posts.filter((p) => p.group !== id))); } catch (e) {}
    }),
  };

  /* ---------- Supabase mode ---------- */
  const FIELDS = "id, name, description, owner, group_members(count)";
  const toGroup = (r, me, joined) => ({ id: r.id, name: r.name, description: r.description || "", members: (r.group_members && r.group_members[0] && r.group_members[0].count) || 0, joined, owner: r.owner === me.id });

  const cloud = {
    async list(me) {
      const [g, m] = await Promise.all([
        db().from("groups").select(FIELDS).order("created_at", { ascending: false }).limit(100),
        db().from("group_members").select("group_id").eq("user_id", me.id),
      ]);
      fail(g.error); fail(m.error);
      const mine = new Set(m.data.map((x) => x.group_id));
      return g.data.map((r) => toGroup(r, me, mine.has(r.id)));
    },
    async get(id, me) {
      const [g, m] = await Promise.all([
        db().from("groups").select(FIELDS).eq("id", id).single(),
        db().from("group_members").select("group_id").eq("group_id", id).eq("user_id", me.id),
      ]);
      if (g.error) throw new Error("This group does not exist.");
      fail(m.error);
      return toGroup(g.data, me, m.data.length > 0);
    },
    async create({ name, description }, me) {
      const { data, error } = await db().from("groups").insert({ name, description }).select(FIELDS).single();
      fail(error);
      fail((await db().from("group_members").insert({ group_id: data.id })).error); // the creator joins automatically
      return { ...toGroup(data, me, true), members: 1 };
    },
    async join(id) { fail((await db().from("group_members").insert({ group_id: id })).error); },
    async leave(id, me) { fail((await db().from("group_members").delete().eq("group_id", id).eq("user_id", me.id)).error); },
    async remove(id) { fail((await db().from("groups").delete().eq("id", id)).error); },
  };

  return remote ? cloud : local;
})();
