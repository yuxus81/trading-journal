-- Trading Journal — migration: trade kind + strategy builder (2026-12-02)
-- Run once in the Supabase SQL editor against the existing database.
-- (Fresh installs get this via the updated supabase/schema.sql instead.)
--
-- 1. trades.kind: 'trade' (executed) or 'missed' (missed trade / learning).
--    Missed entries keep their hypothetical PnL but stay out of every metric,
--    the account balance and the calendar.
-- 2. trades.strategy: the ordered chain of building blocks behind a trade,
--    e.g. [{"cat":"liquidity","name":"Asia Session High"},
--          {"cat":"confirmation","name":"FVG","tf":"5m"}, …].
-- 3. strategy_blocks: the user's own block library (name + category).

alter table trades add column if not exists kind text not null default 'trade';
do $$ begin
  alter table trades add constraint trades_kind_check check (kind in ('trade','missed'));
exception when duplicate_object then null; end $$;

alter table trades add column if not exists strategy jsonb not null default '[]'::jsonb;

create table if not exists strategy_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text not null check (category in ('context','liquidity','confirmation','entry','target')),
  created_at timestamptz not null default now(),
  unique (user_id, category, name)
);

alter table strategy_blocks enable row level security;

drop policy if exists "own strategy blocks" on strategy_blocks;
create policy "own strategy blocks" on strategy_blocks
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant all on strategy_blocks to authenticated;
