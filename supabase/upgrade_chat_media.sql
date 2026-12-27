-- Chat upgrade: delete messages, delete chats, images, files and stickers.
-- Run ONCE in Supabase: SQL Editor > New query > paste > Run.
-- (Run after upgrade_messages_reactions.sql.)

alter table public.messages
  add column if not exists kind text not null default 'text',
  add column if not exists attachment_url text,
  add column if not exists attachment_name text,
  add column if not exists attachment_path text;

alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'sticker', 'image', 'file'));

-- Members can delete messages they sent.
create policy "delete your own messages" on public.messages for delete to authenticated using (sender = auth.uid());

-- "Delete chat" hides a conversation for you only (the other person keeps theirs).
create table public.chat_clears (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  other_id uuid not null references public.profiles(id) on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (user_id, other_id)
);
alter table public.chat_clears enable row level security;
create policy "see your own cleared chats" on public.chat_clears for select to authenticated using (user_id = auth.uid());
create policy "clear chats as yourself" on public.chat_clears for insert to authenticated with check (user_id = auth.uid());
create policy "update your cleared chats" on public.chat_clears for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
