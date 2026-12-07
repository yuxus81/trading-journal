-- Trading Journal — Supabase schema.
-- Run once in the Supabase SQL editor. If a policy/grant name must differ for the
-- running Supabase version, adjust it and note the change here.

-- ACCOUNTS
create table accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  account_type text not null default 'prop',      -- 'prop' | 'live' | 'demo'
  starting_capital numeric not null default 0,
  currency text not null default 'USD',
  created_at timestamptz not null default now()
);

-- CASH EVENTS (payouts, resets, deposits/withdrawals, fees, manual corrections)
create table cash_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null,                              -- 'payout' | 'reset' | 'deposit' | 'withdrawal' | 'fee' | 'adjustment'
  amount numeric not null,                         -- signed (withdrawal/fee negative, deposit positive)
  event_date date not null,
  note text,
  created_at timestamptz not null default now()
);

-- TRADES
create table trades (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset text not null,                             -- e.g. 'MNQ', 'MES' or custom; '' for Learning entries
  title text,                                      -- optional own name, e.g. 'Pre NFP'
  trade_date date not null,
  exec_time time,                                  -- execution time of day
  pnl numeric not null,                            -- typed manually
  rating smallint check (rating between 1 and 10),  -- 1–10 scale (was 1–5 stars until 2026-12-02)
  news jsonb not null default '[]'::jsonb,         -- array of tag strings, e.g. ["CPI 14:30"]
  week_events jsonb not null default '[]'::jsonb,  -- array of tag strings, e.g. ["CPI-Week","NFP-Week"]
  direction text check (direction in ('long','short')),  -- optional
  r_multiple numeric,                              -- typed manually, optional
  setups jsonb not null default '[]'::jsonb,       -- array of setup tag strings, optional
  smt boolean not null default false,              -- SMT confluence present, independent of setup
  confidence smallint check (confidence between 1 and 10),  -- optional
  notes text,                                      -- psychology / mistake notes, optional
  kind text not null default 'trade' check (kind in ('trade','missed')),  -- missed = Learning (missed trade, no-trade day), never counted
  strategy jsonb not null default '[]'::jsonb,     -- ordered chain, each block self-contained: [{cat,name,tf,color}, …]
  created_at timestamptz not null default now()
);

-- TRADE IMAGES (multiple screenshots per trade)
create table trade_images (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references trades(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  storage_path text not null,                      -- path in the storage bucket
  created_at timestamptz not null default now()
);

-- SETUPS (reusable, colored tags for the setup field)
create table setups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  color text not null default 'gray'
);

-- NEWS TAGS (reusable, colored tags for the trade's "news" field)
create table news_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  color text not null default 'gray',
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- STRATEGY BLOCKS / CATEGORIES / SETTINGS — unused since 2026-12-07 (blocks are now
-- written freshly per trade and stored on the step). Kept so no data is lost.
-- STRATEGY BLOCKS (former building-block library)
create table strategy_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text not null,                          -- a strategy_categories.key
  color text,                                      -- own colour; null = the category's colour
  created_at timestamptz not null default now(),
  unique (user_id, category, name)
);

-- STRATEGY CATEGORIES (user-editable; key is what blocks and trades store)
create table strategy_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null,
  name text not null,
  color text not null default 'gray',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);

-- STRATEGY SETTINGS (per user: timeframes offered in the builder)
create table strategy_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  timeframes jsonb not null default '["1m","3m","5m","15m","1h","4h","D"]'::jsonb,
  updated_at timestamptz not null default now()
);

-- WEEK EVENTS (reusable, colored tags for recurring weekly context: CPI-Week, NFP-Week, …)
create table week_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  color text not null default 'gray',
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- Enable RLS
alter table accounts     enable row level security;
alter table cash_events  enable row level security;
alter table trades       enable row level security;
alter table trade_images enable row level security;
alter table setups       enable row level security;
alter table news_tags    enable row level security;
alter table week_events  enable row level security;
alter table strategy_blocks enable row level security;
alter table strategy_categories enable row level security;
alter table strategy_settings enable row level security;

-- RLS policies: only own rows
create policy "own accounts"     on accounts     for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own cash_events"  on cash_events  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own trades"       on trades       for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own trade_images" on trade_images for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own setups"       on setups       for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own news_tags"    on news_tags    for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own week_events"   on week_events   for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own strategy_blocks" on strategy_blocks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own strategy_categories" on strategy_categories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own strategy_settings" on strategy_settings for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Grants for the Data API (required for projects created after 2026-05-30)
grant usage on schema public to authenticated;
grant all on accounts, cash_events, trades, trade_images, setups, news_tags, week_events, strategy_blocks, strategy_categories, strategy_settings to authenticated;

-- Storage bucket for images (private)
insert into storage.buckets (id, name, public) values ('trade-images','trade-images', false)
on conflict (id) do nothing;

create policy "own images read"   on storage.objects for select using (bucket_id = 'trade-images' and owner = auth.uid());
create policy "own images insert" on storage.objects for insert with check (bucket_id = 'trade-images' and owner = auth.uid());
create policy "own images delete" on storage.objects for delete using (bucket_id = 'trade-images' and owner = auth.uid());
