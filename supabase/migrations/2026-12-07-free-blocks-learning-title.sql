-- Trading Journal — migration: free-form strategy blocks, Learning instead of
-- No Trade, optional trade title (2026-12-07)
-- Run once in the Supabase SQL editor. Safe to run twice.

-- 1. Optional title per entry ("Pre NFP", …).
alter table trades add column if not exists title text;

-- 2. "No Trade" entries become Learning entries. Both never counted in any
--    statistic, so no number changes. The asset text "No Trade" was only a
--    marker; Learning entries carry no asset (empty string).
update trades
set kind = 'missed', asset = ''
where lower(trim(asset)) = 'no trade';

-- 3. Strategy steps become self-contained. Until now a step stored a category
--    KEY ({cat:'liquidity', name, tf}) and got its label and colour from the
--    block library. From now on every block is written freshly per trade, so
--    each step carries its own category label and colour:
--    {cat:'Liquidität', name, tf, color}. The colour is the one it showed
--    before (own block colour, else its category's). Steps that already have
--    a colour are left alone, so running this twice changes nothing.
update trades t
set strategy = (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'cat', coalesce(c.name, d.name, s.step ->> 'cat', ''),
        'name', s.step ->> 'name',
        'tf', s.step -> 'tf',
        'color', coalesce(
          (select b.color from strategy_blocks b
            where b.user_id = t.user_id
              and b.category = s.step ->> 'cat'
              and b.name = s.step ->> 'name'
            limit 1),
          c.color, d.color, 'gray')
      )
      order by s.ord
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(t.strategy) with ordinality as s(step, ord)
  left join strategy_categories c
    on c.user_id = t.user_id and c.key = s.step ->> 'cat'
  left join (values
      ('context', 'Kontext', 'gray'),
      ('liquidity', 'Liquidität', 'amber'),
      ('confirmation', 'Bestätigung', 'teal'),
      ('entry', 'Entry', 'blue'),
      ('target', 'Ziel', 'pink')
    ) as d(key, name, color)
    on d.key = s.step ->> 'cat'
)
where jsonb_typeof(t.strategy) = 'array'
  and exists (
    select 1 from jsonb_array_elements(t.strategy) e
    where jsonb_typeof(e) = 'object' and not (e ? 'color')
  );

-- The tables strategy_blocks, strategy_categories and strategy_settings are
-- no longer read by the app. They are kept (not dropped) so nothing is lost.
