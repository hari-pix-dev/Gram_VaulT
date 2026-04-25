-- Run this in Supabase SQL Editor (Database → SQL Editor → New Query)
-- Copy everything below and click Run

create table if not exists posts (
  id bigserial primary key,
  url text default '',
  username text default '@unknown',
  caption text default '',
  category text default 'other',
  emoji text default '📌',
  tags text[] default '{}',
  image_url text default '',
  ai_categorized boolean default false,
  created_at timestamptz default now()
);

-- Allow all operations (since this is personal use, no auth needed)
alter table posts enable row level security;

create policy "Allow all" on posts
  for all
  using (true)
  with check (true);

-- Index for faster queries
create index if not exists posts_category_idx on posts(category);
create index if not exists posts_created_at_idx on posts(created_at desc);
