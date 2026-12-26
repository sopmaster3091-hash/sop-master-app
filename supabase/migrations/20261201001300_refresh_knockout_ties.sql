-- ============================================================================
-- BUOC 2 (chay SAU buoc tao bang 20261201001200): ham phan nhanh loai truc tiep, luu luot di + luot ve.
-- refresh_knockout_ties(mua) doc fixtures_cache (cac tran C1/C2/C3 da FT), ghep luot di/luot ve, tinh tong ban thang,
-- hiep phu, luan luu, ghi knockout_ties, gan fixtures_cache.advanced_club_id va euro_cup_winners.
-- Chay lai bao nhieu lan cung duoc (idempotent). Worker goi ham nay qua RPC sau moi dot ket qua cup.
-- Quy uoc:
--  * Tran cua league phase = tran thu 1..N cua moi doi (N = 8 voi C1/C2, 6 voi C3); tran thu N+1 tro di la loai truc tiep.
--  * Hai tran cua cung cap (doi nha/khach dao nguoc) cach nhau toi da 21 ngay la hai luot.
--  * Tran khong co luot doi ung va da qua 21 ngay (hoac da den hiep phu/luan luu) la tran duy nhat (chung ket).
--  * Luan luu ma khong co ti so: advanced_club_id = null, status = 'undetermined' (khong doan).
-- ============================================================================
create or replace function refresh_knockout_ties(p_season text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare n integer;
begin
  drop table if exists pg_temp._fx;
  drop table if exists pg_temp._ko;
  drop table if exists pg_temp._ties;

  -- 1) moi tran mot dong (nhieu nguon cung ghi mot tran), uu tien dong co ti so
  create temp table _fx as
  select distinct on (league_code, season, kickoff_utc, home_club_id, away_club_id)
         league_code as cup, season, kickoff_utc as ko, home_club_id as h, away_club_id as a,
         goals_home as gh, goals_away as ga, decided_in as dec, et_goals_home as eh, et_goals_away as ea,
         pen_goals_home as ph, pen_goals_away as pa
  from fixtures_cache
  where league_code in ('C1','C2','C3') and status = 'FT' and home_club_id is not null and away_club_id is not null
    and (p_season is null or season = p_season)
  order by league_code, season, kickoff_utc, home_club_id, away_club_id, (goals_home is null), provider;

  -- 2) loai truc tiep = tran thu N+1 tro di cua doi
  create temp table _ko as
  with appear as (
    select cup, season, ko, h, a, h as team from _fx union all select cup, season, ko, h, a, a from _fx
  ), ranked as (
    select cup, season, ko, h, a, team, row_number() over (partition by cup, season, team order by ko) as rn from appear
  ), per_fixture as (
    select cup, season, ko, h, a, max(rn) as max_rn from ranked group by cup, season, ko, h, a
  )
  select f.* from _fx f join per_fixture p using (cup, season, ko, h, a)
  where p.max_rn > case f.cup when 'C3' then 6 else 8 end;

  -- 3) ghep thanh cap dau: luot di (k1) + luot ve (k2), hoac tran duy nhat
  create temp table _ties as
  select k1.cup, k1.season, k1.ko as ko1, k1.h as ca, k1.a as cb, k1.gh as g1a, k1.ga as g1b,
         k1.dec as dec1, k1.eh as eh1, k1.ea as ea1, k1.ph as ph1, k1.pa as pa1,
         k2.ko as ko2, k2.h as h2, k2.a as a2, k2.gh as g2_home, k2.ga as g2_away, k2.eh as et2_home, k2.ea as et2_away,
         k2.dec as dec2, k2.ph as ph2, k2.pa as pa2,
         case when k2.ko is not null then 'two'
              when k1.dec is not null or k1.ko <= now() - interval '21 days' then 'single'
              else 'open' end as kind
  from _ko k1
  left join _ko k2 on k2.cup = k1.cup and k2.season = k1.season and k2.h = k1.a and k2.a = k1.h
                   and k2.ko > k1.ko and k2.ko <= k1.ko + interval '21 days'
  where not exists (select 1 from _ko p where p.cup = k1.cup and p.season = k1.season and p.h = k1.a and p.a = k1.h
                                          and p.ko < k1.ko and p.ko >= k1.ko - interval '21 days');   -- k1 khong phai luot ve cua cap khac

  -- 4) ghi knockout_ties. Luot ve: B la chu nha. Ban thang cua A o luot ve = ban thang khach (tinh them hiep phu).
  with calc as (
    select t.*,
      case t.kind when 'two' then t.g1a + coalesce(t.et2_away, t.g2_away) else coalesce(t.ea1, t.g1a) end as agg_a,
      case t.kind when 'two' then t.g1b + coalesce(t.et2_home, t.g2_home) else coalesce(t.eh1, t.g1b) end as agg_b,
      case t.kind when 'two' then t.dec2 else t.dec1 end as dec,
      case t.kind when 'two' then t.pa2 else t.ph1 end as pen_a,     -- luot ve A la khach (pa2); tran duy nhat A la chu nha (ph1)
      case t.kind when 'two' then t.ph2 else t.pa1 end as pen_b
    from _ties t
  )
  insert into knockout_ties as kt (tie_id, cup_code, season, club_a, club_b, leg1_kickoff, leg1_goals_a, leg1_goals_b,
      leg2_kickoff, leg2_goals_a, leg2_goals_b, leg2_et_goals_a, leg2_et_goals_b, decided_in, pen_a, pen_b, agg_a, agg_b,
      advanced_club_id, status, last_kickoff, last_home, last_away, updated_at)
  select c.cup || '_' || c.season || '_' || to_char(c.ko1 at time zone 'UTC', 'YYYYMMDD') || '_' || c.ca || '_' || c.cb,
         c.cup, c.season, c.ca, c.cb, c.ko1, c.g1a, c.g1b,
         c.ko2, case when c.kind = 'two' then c.g2_away end, case when c.kind = 'two' then c.g2_home end,
         case when c.kind = 'two' then c.et2_away end, case when c.kind = 'two' then c.et2_home end,
         c.dec, c.pen_a, c.pen_b, c.agg_a, c.agg_b,
         case
           when c.kind = 'open' or c.agg_a is null or c.agg_b is null then null
           when c.agg_a <> c.agg_b then case when c.agg_a > c.agg_b then c.ca else c.cb end
           when c.dec = 'PEN' and c.pen_a is not null and c.pen_b is not null and c.pen_a <> c.pen_b
                then case when c.pen_a > c.pen_b then c.ca else c.cb end
           else null
         end,
         case when c.kind = 'open' then 'pending_leg2' else 'undetermined' end,   -- 'decided' dat o cau lenh ngay sau khi co nguoi di tiep
         coalesce(c.ko2, c.ko1), case when c.kind = 'two' then c.h2 else c.ca end, case when c.kind = 'two' then c.a2 else c.cb end, now()
  from calc c
  on conflict (tie_id) do update set
    leg1_goals_a = excluded.leg1_goals_a, leg1_goals_b = excluded.leg1_goals_b, leg2_kickoff = excluded.leg2_kickoff,
    leg2_goals_a = excluded.leg2_goals_a, leg2_goals_b = excluded.leg2_goals_b, leg2_et_goals_a = excluded.leg2_et_goals_a,
    leg2_et_goals_b = excluded.leg2_et_goals_b, decided_in = excluded.decided_in, pen_a = excluded.pen_a, pen_b = excluded.pen_b,
    agg_a = excluded.agg_a, agg_b = excluded.agg_b, advanced_club_id = excluded.advanced_club_id, status = excluded.status,
    last_kickoff = excluded.last_kickoff, last_home = excluded.last_home, last_away = excluded.last_away, updated_at = now();
  get diagnostics n = row_count;

  update knockout_ties set status = 'decided' where advanced_club_id is not null and status <> 'decided' and (p_season is null or season = p_season);

  -- 5) gan CLB di tiep vao tran cuoi cua cap trong fixtures_cache (moi nguon)
  update fixtures_cache f set advanced_club_id = t.advanced_club_id
  from knockout_ties t
  where f.league_code = t.cup_code and f.season = t.season and f.kickoff_utc = t.last_kickoff
    and f.home_club_id = t.last_home and f.away_club_id = t.last_away
    and t.status in ('decided','undetermined') and f.advanced_club_id is distinct from t.advanced_club_id
    and (p_season is null or f.season = p_season);

  -- 6) doi vo dich: tran cuoi cung cua moi cup (tu 15/5 nam sau mua), la tran duy nhat da co nguoi di tiep
  insert into euro_cup_winners (cup_code, season, winner_club_id, entry_tier, decided_at, updated_at)
  select distinct on (t.cup_code, t.season) t.cup_code, t.season, t.advanced_club_id,
         case when t.cup_code = 'C3' then 'EURO' else 'C1' end, t.last_kickoff, now()
  from knockout_ties t
  where t.status = 'decided' and t.leg2_kickoff is null and t.last_kickoff >= make_date(t.season::int + 1, 5, 15)::timestamptz
    and (p_season is null or t.season = p_season)
  order by t.cup_code, t.season, t.last_kickoff desc
  on conflict (cup_code, season) do update set winner_club_id = excluded.winner_club_id, entry_tier = excluded.entry_tier,
    decided_at = excluded.decided_at, updated_at = now();

  return n;
end;
$fn$;

revoke all on function refresh_knockout_ties(text) from public, anon, authenticated;
grant execute on function refresh_knockout_ties(text) to service_role;

-- Chay lan dau (tat ca cac mua). Worker se goi lai qua RPC: POST /rest/v1/rpc/refresh_knockout_ties {"p_season":"2026"}
select refresh_knockout_ties();
