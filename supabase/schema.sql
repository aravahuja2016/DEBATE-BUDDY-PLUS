-- Debating Rovers+ — Supabase schema
-- Run this once in: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- It is safe to run again (everything is "if not exists" / "or replace").
--
-- Security model: only the Vercel serverless functions talk to these tables, using the
-- server-side secret / service_role key. Row Level Security is ON and there are deliberately
-- NO policies, so the public (anon / publishable) key cannot read or write anything here.

create table if not exists public.debates (
  id           uuid primary key,
  client_id    uuid not null,                       -- random id generated in the visitor's browser
  topic        text not null check (char_length(topic) between 1 and 120),
  user_name    text not null default 'friend' check (char_length(user_name) <= 30),
  user_country text not null,
  user_stance  text not null default 'for' check (user_stance in ('for', 'against')),
  bots         jsonb not null default '[]'::jsonb,  -- e.g. ["Japan","Brazil"]
  status       text not null default 'live' check (status in ('live', 'ended')),
  rounds       integer not null default 0 check (rounds >= 0),
  created_at   timestamptz not null default now(),
  ended_at     timestamptz
);

create table if not exists public.messages (
  id         bigint generated always as identity primary key,
  debate_id  uuid not null references public.debates (id) on delete cascade,
  seq        integer not null check (seq >= 0),
  speaker    text not null check (speaker in ('you', 'rob', 'bot')),
  country    text,                                  -- set when speaker = 'bot'
  content    text not null check (char_length(content) between 1 and 1200),
  source     text check (source in ('ai', 'local')),
  created_at timestamptz not null default now(),
  unique (debate_id, seq)                           -- makes retries idempotent
);

create index if not exists debates_client_created_idx on public.debates (client_id, created_at desc);
create index if not exists messages_debate_seq_idx on public.messages (debate_id, seq);

alter table public.debates  enable row level security;
alter table public.messages enable row level security;
-- No policies on purpose. The service_role / secret key bypasses RLS; the anon key gets nothing.

-- Optional housekeeping: delete debates older than 90 days (uncomment to use; requires the pg_cron extension).
-- select cron.schedule('prune-old-debates', '17 3 * * *',
--   $$ delete from public.debates where created_at < now() - interval '90 days' $$);
