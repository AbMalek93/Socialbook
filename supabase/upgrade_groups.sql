-- Groups upgrade for Socialbook (public groups).
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (Run after the other upgrade files.)

create table public.groups (
  id bigint generated always as identity primary key,
  name text not null check (length(name) between 2 and 60),
  description text not null default '' check (length(description) <= 300),
  owner uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id bigint not null references public.groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

alter table public.posts add column if not exists group_id bigint references public.groups(id) on delete cascade;
create index posts_group_idx on public.posts (group_id, created_at desc);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

create policy "groups are readable by members" on public.groups for select to authenticated using (true);
create policy "members create groups" on public.groups for insert to authenticated with check (owner = auth.uid());
create policy "owners edit their groups" on public.groups for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "owners delete their groups" on public.groups for delete to authenticated using (owner = auth.uid());

create policy "group members are readable" on public.group_members for select to authenticated using (true);
create policy "members join as themselves" on public.group_members for insert to authenticated with check (user_id = auth.uid());
create policy "members leave as themselves" on public.group_members for delete to authenticated using (user_id = auth.uid());

-- Only group members can post inside a group. Posts outside groups work as before.
drop policy if exists "members add their own posts" on public.posts;
create policy "members add their own posts" on public.posts for insert to authenticated with check (
  user_id = auth.uid()
  and (group_id is null or exists (select 1 from public.group_members m where m.group_id = posts.group_id and m.user_id = auth.uid()))
);
