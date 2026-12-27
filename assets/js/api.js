/* api.js - Shared posts, likes and file uploads using Supabase.
   Only used when config.js is filled in (Auth.remote). app.js calls these four functions:
   Api.list, Api.create, Api.remove, Api.setReaction (plus profile and comment helpers). */
const Api = (() => {
  const PAGE_SIZE = 10;
  const BUCKET = "media";
  const FIELDS = "id, text, image_url, video_url, media_path, created_at, user_id, page_id, pages(name), profiles(name, avatar_url), likes(user_id, kind), comments(count), privacy, comment_policy, archived, edited_at";
  const db = () => Auth.client;
  const fail = (error) => { if (error) throw new Error(error.message || "Something went wrong. Try again."); };

  // Turn a database row into the post shape that app.js draws.
  const toPost = (row, me) => ({
    id: row.id, ts: new Date(row.created_at).getTime(),
    authorId: row.user_id, pageId: row.page_id, authorName: (row.page_id && row.pages && row.pages.name) || (row.profiles && row.profiles.name) || "Member",
    avatarUrl: row.page_id ? null : row.profiles && row.profiles.avatar_url,
    text: row.text || "", imageUrl: row.image_url, videoUrl: row.video_url, mediaPath: row.media_path,
    likes: row.likes.length, reaction: (row.likes.find((l) => l.user_id === me.id) || {}).kind || null,
    comments: (row.comments && row.comments[0] && row.comments[0].count) || 0, mine: row.user_id === me.id,
    privacy: row.privacy, commentPolicy: row.comment_policy, archived: row.archived, edited: !!row.edited_at,
  });

  const toProfile = (r, me, postCount) => ({ id: r.id, name: r.name, avatar: r.avatar_url || "", cover: r.cover_url || "", bio: r.bio || "", work: r.work || "",
    education: r.education || "", location: r.location || "", joined: new Date(r.created_at).getTime(), postCount, isMe: r.id === me.id });
  const COMMENT_FIELDS = "id, body, created_at, user_id, profiles(name, avatar_url)";
  const toComment = (r, me) => ({ id: r.id, text: r.body, ts: new Date(r.created_at).getTime(), authorId: r.user_id,
    authorName: (r.profiles && r.profiles.name) || "Member", avatarUrl: r.profiles && r.profiles.avatar_url, mine: r.user_id === me.id });
  const blobOf = async (dataUrl) => (await fetch(dataUrl)).blob();

  async function upload(blob, ext, me) {
    const path = `${me.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await db().storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
    fail(error);
    return { path, url: db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
  }

  return {
    pageSize: PAGE_SIZE,

    // filter: { authorId, photosOnly } (both optional)
    async list(page, me, filter = {}) {
      const from = page * PAGE_SIZE;
      let q = db().from("posts").select(FIELDS).order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
      if (filter.groupId) q = q.eq("group_id", filter.groupId); else q = q.is("group_id", null); // group posts stay inside their group
      if (filter.pageId) q = q.eq("page_id", filter.pageId);
      if (filter.authorId) q = q.eq("user_id", filter.authorId).is("page_id", null); // posts made as a page are not on your own profile
      if (filter.photosOnly) q = q.not("image_url", "is", null);
      if (filter.videoOnly) q = q.not("video_url", "is", null);
      q = q.eq("archived", !!filter.archived); // archived posts only show in the Archive view
      const { data, error } = await q;
      fail(error);
      return data.map((row) => toPost(row, me));
    },

    // input: { text, photoData (data URL, optional), videoBlob (File, optional) }
    async create({ text, photoData, videoBlob, groupId, pageId }, me) {
      let file = null, ext = "jpg";
      if (videoBlob) { file = videoBlob; ext = (videoBlob.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4"; }
      else if (photoData) file = await (await fetch(photoData)).blob();

      const media = file ? await upload(file, ext, me) : null;
      const row = { text };
      if (groupId) row.group_id = groupId;
      if (pageId) row.page_id = pageId;
      if (media) { row.media_path = media.path; row[videoBlob ? "video_url" : "image_url"] = media.url; }

      const { data, error } = await db().from("posts").insert(row).select(FIELDS).single();
      if (error) { if (media) await db().storage.from(BUCKET).remove([media.path]); fail(error); }
      return toPost(data, me);
    },

    async remove(post) {
      const { error } = await db().from("posts").delete().eq("id", post.id);
      fail(error);
      if (post.mediaPath) await db().storage.from(BUCKET).remove([post.mediaPath]);
    },

    async profile(id, me) {
      const { data, error } = await db().from("profiles").select("*").eq("id", id).single();
      fail(error);
      const { count, error: e2 } = await db().from("posts").select("id", { count: "exact", head: true }).eq("user_id", id);
      fail(e2);
      return toProfile(data, me, count || 0);
    },

    // fields: { name, bio, work, education, location, avatarData?, coverData? } (data URLs for images)
    async updateProfile(f, me) {
      const row = { name: f.name, bio: f.bio, work: f.work, education: f.education, location: f.location };
      if (f.avatarData) row.avatar_url = (await upload(await blobOf(f.avatarData), "jpg", me)).url;
      if (f.coverData) row.cover_url = (await upload(await blobOf(f.coverData), "jpg", me)).url;
      const { error } = await db().from("profiles").update(row).eq("id", me.id);
      fail(error);
      await db().auth.updateUser({ data: { name: f.name } });
      return this.profile(me.id, me);
    },

    async comments(postId, me) {
      const { data, error } = await db().from("comments").select(COMMENT_FIELDS).eq("post_id", postId).order("created_at", { ascending: true });
      fail(error);
      return data.map((r) => toComment(r, me));
    },
    async addComment(postId, text, me) {
      const { data, error } = await db().from("comments").insert({ post_id: postId, body: text }).select(COMMENT_FIELDS).single();
      if (error && /row-level security/i.test(error.message)) throw new Error("The author limited who can comment on this post.");
      fail(error);
      return toComment(data, me);
    },
    async removeComment(id) { const { error } = await db().from("comments").delete().eq("id", id); fail(error); },

    // kind: "like" | "love" | "haha" | "wow" | "sad" | "angry", or null to remove your reaction
    async get(id, me) {
      const { data, error } = await db().from("posts").select(FIELDS).eq("id", id).single();
      if (error) throw new Error("This post is not available.");
      return toPost(data, me);
    },
    async getMany(ids, me) {
      const { data, error } = await db().from("posts").select(FIELDS).in("id", ids).order("created_at", { ascending: false });
      fail(error);
      return data.map((r) => toPost(r, me));
    },
    async setReaction(postId, kind, me) {
      const { error } = kind
        ? await db().from("likes").upsert({ post_id: postId, user_id: me.id, kind }, { onConflict: "post_id,user_id" })
        : await db().from("likes").delete().eq("post_id", postId).eq("user_id", me.id);
      fail(error);
    },
  };
})();
