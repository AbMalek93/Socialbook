-- Friends, follows and notifications upgrade for Socialbook.
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (Run schema.sql and upgrade_profile_comments.sql first.)

create table public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
-- one friendship row per pair of people, whoever asked first
create unique index friendships_pair_idx on public.friendships (least(requester, addressee), greatest(requester, addressee));

create table public.follows (
  follower uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  following uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, following),
  check (follower <> following)
);

alter table public.friendships enable row level security;
alter table public.follows enable row level security;

create policy "see accepted friendships and your own requests" on public.friendships for select to authenticated
  using (status = 'accepted' or requester = auth.uid() or addressee = auth.uid());
create policy "send friend requests as yourself" on public.friendships for insert to authenticated
  with check (requester = auth.uid() and status = 'pending');
create policy "accept requests sent to you" on public.friendships for update to authenticated
  using (addressee = auth.uid() and status = 'pending') with check (addressee = auth.uid() and status = 'accepted');
create policy "cancel, decline or remove friendships" on public.friendships for delete to authenticated
  using (requester = auth.uid() or addressee = auth.uid());

create policy "follows are readable by members" on public.follows for select to authenticated using (true);
create policy "members follow as themselves" on public.follows for insert to authenticated with check (follower = auth.uid());
create policy "members unfollow as themselves" on public.follows for delete to authenticated using (follower = auth.uid());
