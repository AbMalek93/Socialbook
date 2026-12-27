-- Pages, page dashboard and privacy settings for Socialbook.
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (Run after the other upgrade files, including upgrade_groups.sql.)

-- Pages ---------------------------------------------------------------
create table public.pages (
  id bigint generated always as identity primary key,
  name text not null check (length(name) between 2 and 80),
  category text not null default 'Other' check (length(category) <= 40),
  description text not null default '' check (length(description) <= 500),
  owner uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.page_follows (
  page_id bigint not null references public.pages(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (page_id, user_id)
);

alter table public.posts add column if not exists page_id bigint references public.pages(id) on delete cascade;
create index posts_page_idx on public.posts (page_id, created_at desc);

alter table public.pages enable row level security;
alter table public.page_follows enable row level security;

create policy "pages are readable by members" on public.pages for select to authenticated using (true);
create policy "members create pages" on public.pages for insert to authenticated with check (owner = auth.uid());
create policy "owners edit their pages" on public.pages for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "owners delete their pages" on public.pages for delete to authenticated using (owner = auth.uid());

create policy "page follows are readable" on public.page_follows for select to authenticated using (true);
create policy "members follow pages as themselves" on public.page_follows for insert to authenticated with check (user_id = auth.uid());
create policy "members unfollow pages as themselves" on public.page_follows for delete to authenticated using (user_id = auth.uid());

-- Posts: members post normally, group members post in groups, and only the owner posts as a page.
drop policy if exists "members add their own posts" on public.posts;
create policy "members add their own posts" on public.posts for insert to authenticated with check (
  user_id = auth.uid()
  and (group_id is null or exists (select 1 from public.group_members m where m.group_id = posts.group_id and m.user_id = auth.uid()))
  and (page_id is null or exists (select 1 from public.pages p where p.id = posts.page_id and p.owner = auth.uid()))
);

-- Privacy: who can message you --------------------------------------------
alter table public.profiles add column if not exists message_from text not null default 'everyone';
alter table public.profiles drop constraint if exists profiles_message_from_check;
alter table public.profiles add constraint profiles_message_from_check check (message_from in ('everyone', 'friends'));

drop policy if exists "send messages as yourself" on public.messages;
create policy "send messages as yourself" on public.messages for insert to authenticated with check (
  sender = auth.uid() and (
    exists (select 1 from public.profiles p where p.id = recipient and p.message_from = 'everyone')
    or exists (select 1 from public.friendships f where f.status = 'accepted'
               and ((f.requester = sender and f.addressee = recipient) or (f.requester = recipient and f.addressee = sender)))
  )
);
