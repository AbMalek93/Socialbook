-- Messages and reactions upgrade for Socialbook.
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (Run schema.sql first, then the other upgrade files.)

create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (sender <> recipient)
);
create index messages_sender_idx on public.messages (sender, created_at);
create index messages_recipient_idx on public.messages (recipient, created_at);

alter table public.messages enable row level security;
create policy "read your own messages" on public.messages for select to authenticated
  using (sender = auth.uid() or recipient = auth.uid());
create policy "send messages as yourself" on public.messages for insert to authenticated
  with check (sender = auth.uid());

-- Reactions: the existing likes table gets a type.
alter table public.likes add column if not exists kind text not null default 'like';
alter table public.likes drop constraint if exists likes_kind_check;
alter table public.likes add constraint likes_kind_check check (kind in ('like', 'love', 'haha', 'wow', 'sad', 'angry'));
create policy "change your own reaction" on public.likes for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
