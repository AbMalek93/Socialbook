-- Stories and story views for Socialbook (stories last 24 hours).
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.

create table public.stories (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  image_url text not null,
  media_path text,
  caption text not null default '' check (length(caption) <= 140),
  created_at timestamptz not null default now()
);
create index stories_created_idx on public.stories (created_at desc);

create table public.story_views (
  story_id bigint not null references public.stories(id) on delete cascade,
  viewer_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

alter table public.stories enable row level security;
alter table public.story_views enable row level security;

create policy "stories are readable by members" on public.stories for select to authenticated using (true);
create policy "members add their own stories" on public.stories for insert to authenticated with check (user_id = auth.uid());
create policy "members delete their own stories" on public.stories for delete to authenticated using (user_id = auth.uid());

-- You see your own views; the story owner sees everyone who viewed.
create policy "viewers and story owners see views" on public.story_views for select to authenticated
  using (viewer_id = auth.uid() or exists (select 1 from public.stories s where s.id = story_id and s.user_id = auth.uid()));
create policy "members record their own views" on public.story_views for insert to authenticated with check (viewer_id = auth.uid());
