-- Them 3 cot chap the vao view cong khai ma giao dien doc. Chay lai khong loi.
do $$
declare d text := pg_get_viewdef('public.v_public_matches'::regclass, true);
begin
  if position('card_handicap_line' in d) = 0 then
    d := regexp_replace(rtrim(d, ';'), '\s+FROM baseline_scans b', ', sm.card_handicap_line, sm.card_odds_home, sm.card_odds_away FROM baseline_scans b');
    execute 'create or replace view public.v_public_matches as ' || d;
  end if;
end $$;
notify pgrst, 'reload schema';
