-- Trading Journal — migration: own strategy categories + own timeframes (2026-12-03)
-- Run once in the Supabase SQL editor. Safe to run twice.

-- 1. Blocks may now belong to any category the user creates, not just the
--    five built-in ones.
alter table strategy_blocks drop constraint if exists strategy_blocks_category_check;

-- 2. The user's categories. `key` is what trades and blocks store, so a
--    category can be renamed or recoloured without touching any trade.
--    The five built-in keys (context, liquidity, confirmation, entry,
--    target) are written here by the app on first load.
create table if not exists strategy_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null,
  name text not null,
  color text not null default 'gray',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);

alter table strategy_categories enable row level security;
drop policy if exists "own strategy categories" on strategy_categories;
create policy "own strategy categories" on strategy_categories
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant all on strategy_categories to authenticated;

-- 3. Per-user builder settings: which timeframes the step editor offers.
create table if not exists strategy_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  timeframes jsonb not null default '["1m","3m","5m","15m","1h","4h","D"]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table strategy_settings enable row level security;
drop policy if exists "own strategy settings" on strategy_settings;
create policy "own strategy settings" on strategy_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant all on strategy_settings to authenticated;
