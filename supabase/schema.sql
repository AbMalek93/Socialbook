-- Socialbook database setup for Supabase.
-- Run ONCE: Supabase dashboard > SQL Editor > New query > paste this file > Run.

-- 1. Tables ------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  text text not null default '',
  image_url text,
  video_url text,
  media_path text,
  created_at timestamptz not null default now(),
  constraint posts_text_len check (length(text) <= 2000),
  constraint posts_not_empty check (length(text) > 0 or image_url is not null or video_url is not null)
);
create index posts_created_idx on public.posts (created_at desc);

create table public.likes (
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);

-- 2. Create a profile automatically when someone signs up ----------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Security rules (Row Level Security) ------------------------------------
alter table public.profiles enable row level security;
alter table public.posts    enable row level security;
alter table public.likes    enable row level security;

create policy "profiles are readable by members" on public.profiles for select to authenticated using (true);
create policy "posts are readable by members"    on public.posts    for select to authenticated using (true);
create policy "members add their own posts"      on public.posts    for insert to authenticated with check (user_id = auth.uid());
create policy "members delete their own posts"   on public.posts    for delete to authenticated using (user_id = auth.uid());
create policy "likes are readable by members"    on public.likes    for select to authenticated using (true);
create policy "members add their own likes"      on public.likes    for insert to authenticated with check (user_id = auth.uid());
create policy "members remove their own likes"   on public.likes    for delete to authenticated using (user_id = auth.uid());

-- 4. File storage for photos and videos (50 MB per file) ---------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 52428800)
on conflict (id) do nothing;

create policy "anyone can view media" on storage.objects for select using (bucket_id = 'media');
create policy "members upload to their own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "members delete their own files" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
