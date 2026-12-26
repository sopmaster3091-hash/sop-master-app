alter table public.match_side_markets
  add column if not exists card_handicap_line numeric,
  add column if not exists card_odds_home numeric,
  add column if not exists card_odds_away numeric;
notify pgrst, 'reload schema';
