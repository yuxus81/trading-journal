-- Trading Journal — migration: block colours + rating 1–10 (2026-12-02)
-- Run once in the Supabase SQL editor. Safe to run twice: the rating
-- conversion only happens while the old 1–5 rule is still in place.

-- 1. Own colour per strategy block (null = the category's colour).
alter table strategy_blocks add column if not exists color text;

-- 2. Rating moves from 1–5 stars to a 1–10 scale. Existing ratings are
--    doubled so they keep their meaning: 5 stars -> 10, 3 stars -> 6.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'trades_rating_check'
      and pg_get_constraintdef(oid) like '%<= 5%'
  ) then
    alter table trades drop constraint trades_rating_check;
    update trades set rating = rating * 2 where rating is not null;
    alter table trades add constraint trades_rating_check check (rating between 1 and 10);
  end if;
end $$;
