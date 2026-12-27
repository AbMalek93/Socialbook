-- Post options: edit, privacy, who can comment, archive, save, turn off notifications.
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (Run after the other upgrade files.)

alter table public.posts
  add column if not exists privacy text not null default 'public',
  add column if not exists comment_policy text not null default 'everyone',
  add column if not exists archived boolean not null default false,
  add column if not exists edited_at timestamptz;

alter table public.posts drop constraint if exists posts_privacy_check;
alter table public.posts add constraint posts_privacy_check check (privacy in ('public', 'friends', 'only_me'));
alter table public.posts drop constraint if exists posts_comment_policy_check;
alter table public.posts add constraint posts_comment_policy_check check (comment_policy in ('everyone', 'friends', 'nobody'));

-- Owners can edit their own posts.
create policy "members edit their own posts" on public.posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Who can see a post: public, friends only, or only the owner. Archived posts are visible to the owner only.
drop policy if exists "posts are readable by members" on public.posts;
create policy "posts are readable by their audience" on public.posts for select to authenticated using (
  (archived = false or user_id = auth.uid())
  and (
    privacy = 'public' or user_id = auth.uid()
    or (privacy = 'friends' and exists (
      select 1 from public.friendships f where f.status = 'accepted'
      and ((f.requester = posts.user_id and f.addressee = auth.uid()) or (f.requester = auth.uid() and f.addressee = posts.user_id))))
  )
);

-- Who can comment: everyone, friends only, or no one (the owner can always comment).
drop policy if exists "members add their own comments" on public.comments;
create policy "members add their own comments" on public.comments for insert to authenticated with check (
  user_id = auth.uid() and exists (
    select 1 from public.posts p where p.id = post_id and (
      p.user_id = auth.uid() or p.comment_policy = 'everyone'
      or (p.comment_policy = 'friends' and exists (
        select 1 from public.friendships f where f.status = 'accepted'
        and ((f.requester = p.user_id and f.addressee = auth.uid()) or (f.requester = auth.uid() and f.addressee = p.user_id))))
    )
  )
);

-- Saved posts and muted posts (your own lists).
create table public.saved_posts (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id bigint not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create table public.post_mutes (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id bigint not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
alter table public.saved_posts enable row level security;
alter table public.post_mutes enable row level security;
create policy "see your saved posts" on public.saved_posts for select to authenticated using (user_id = auth.uid());
create policy "save posts as yourself" on public.saved_posts for insert to authenticated with check (user_id = auth.uid());
create policy "unsave your posts" on public.saved_posts for delete to authenticated using (user_id = auth.uid());
create policy "see your muted posts" on public.post_mutes for select to authenticated using (user_id = auth.uid());
create policy "mute posts as yourself" on public.post_mutes for insert to authenticated with check (user_id = auth.uid());
create policy "unmute your posts" on public.post_mutes for delete to authenticated using (user_id = auth.uid());
