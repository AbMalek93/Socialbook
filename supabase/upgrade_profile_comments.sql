-- Profile + comments upgrade for Socialbook.
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (New project? Run schema.sql first, then this file.)

alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists cover_url  text,
  add column if not exists bio        text not null default '',
  add column if not exists work       text not null default '',
  add column if not exists education  text not null default '',
  add column if not exists location   text not null default '';

alter table public.profiles drop constraint if exists profiles_lengths;
alter table public.profiles add constraint profiles_lengths check (
  length(name) between 1 and 60 and length(bio) <= 300 and length(work) <= 100
  and length(education) <= 100 and length(location) <= 100);

create policy "members edit their own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments (post_id, created_at);

alter table public.comments enable row level security;
create policy "comments are readable by members" on public.comments for select to authenticated using (true);
create policy "members add their own comments"   on public.comments for insert to authenticated with check (user_id = auth.uid());
create policy "members delete their own comments" on public.comments for delete to authenticated using (user_id = auth.uid());
