-- ============================================================================
-- Cup C1/C2/C3 sau league phase: hang 1-8 vao thang vong 16 doi, hang 9-24 da PLAY-OFF (hai luot) de gianh quyen di tiep,
-- hang 25-36 bi loai. Chay SAU 20261201001200 va 20261201001300. Chay lai nhieu lan van an toan.
-- refresh_cup_bracket(mua): (1) goi refresh_knockout_ties, (2) tinh bang league phase cuoi cung + vung (DIRECT_R16 / PLAYOFF / OUT),
-- (3) danh nhan vong cho moi cap dau (PLAYOFF, R16, QF, SF, F) + hang league phase cua hai doi, (4) view v_cup_progress.
-- Gioi han: xep hang league phase theo diem, hieu so, ban thang, ma CLB (UEFA con xet them ban thang san khach, so tran thang... chua co du lieu).
-- Cap dau cua vong sau theo boc tham: khong suy ra duoc, chi hien khi tran da co lich/ket qua trong fixtures_cache.
-- ============================================================================
alter table cup_league_phase add column if not exists gf int;
alter table cup_league_phase add column if not exists zone text check (zone in ('DIRECT_R16','PLAYOFF','OUT'));
alter table cup_league_phase add column if not exists phase_complete boolean default false;   -- du 36 doi va moi doi da du so tran
alter table knockout_ties add column if not exists stage text check (stage in ('PLAYOFF','R16','QF','SF','F'));
alter table knockout_ties add column if not exists rank_a int;   -- hang league phase cua doi A
alter table knockout_ties add column if not exists rank_b int;

create or replace function refresh_cup_bracket(p_season text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare n integer;
begin
  perform refresh_knockout_ties(p_season);

  -- 1) bang league phase: N tran dau cua moi doi (C1/C2 = 8, C3 = 6), tinh theo ti so 90 phut
  with fx as (
    select distinct on (league_code, season, kickoff_utc, home_club_id, away_club_id)
           league_code as cup, season, kickoff_utc as ko, home_club_id as h, away_club_id as a, goals_home as gh, goals_away as ga
    from fixtures_cache
    where league_code in ('C1','C2','C3') and status = 'FT' and home_club_id is not null and away_club_id is not null
      and goals_home is not null and goals_away is not null and (p_season is null or season = p_season)
    order by league_code, season, kickoff_utc, home_club_id, away_club_id, provider
  ), appear as (
    select cup, season, ko, h as team, gh as scored, ga as conceded from fx
    union all select cup, season, ko, a, ga, gh from fx
  ), ranked as (
    select *, row_number() over (partition by cup, season, team order by ko) as rn from appear
  ), phase as (
    select cup, season, team, count(*) as played,
           sum(case when scored > conceded then 3 when scored = conceded then 1 else 0 end) as points,
           sum(scored) as gf, sum(scored - conceded) as gd
    from ranked where rn <= case cup when 'C3' then 6 else 8 end group by cup, season, team
  ), pos as (
    select p.*, row_number() over (partition by cup, season order by points desc, gd desc, gf desc, team) as position,
           count(*) over (partition by cup, season) as teams, min(played) over (partition by cup, season) as min_played
    from phase p
  )
  insert into cup_league_phase (league_code, season, team_id, position, played, points, goal_diff, gf, zone, phase_complete, updated_at)
  select cup, season, team, position::int, played::int, points::int, gd::int, gf::int,
         case when position <= 8 then 'DIRECT_R16' when position <= 24 then 'PLAYOFF' else 'OUT' end,
         (teams >= 36 and min_played >= case cup when 'C3' then 6 else 8 end), now()
  from pos
  on conflict (league_code, season, team_id) do update set
    position = excluded.position, played = excluded.played, points = excluded.points, goal_diff = excluded.goal_diff,
    gf = excluded.gf, zone = excluded.zone, phase_complete = excluded.phase_complete, updated_at = now();

  -- 2) vong cua tung cap: thu tu cap thu k cua doi trong loai truc tiep (+1 neu doi vao thang vong 16 doi vi bo qua play-off)
  with club_ties as (
    select t.tie_id, t.cup_code, t.season, v.club,
           row_number() over (partition by t.cup_code, t.season, v.club order by t.leg1_kickoff) as ord
    from knockout_ties t cross join lateral (values (t.club_a), (t.club_b)) as v(club)
    where p_season is null or t.season = p_season
  ), staged as (
    select c.tie_id, max(c.ord + case when cp.position <= 8 then 1 else 0 end) as idx
    from club_ties c
    left join cup_league_phase cp on cp.league_code = c.cup_code and cp.season = c.season and cp.team_id = c.club
    group by c.tie_id
  )
  update knockout_ties t set
    stage = case s.idx when 1 then 'PLAYOFF' when 2 then 'R16' when 3 then 'QF' when 4 then 'SF' else 'F' end,
    rank_a = (select position from cup_league_phase where league_code = t.cup_code and season = t.season and team_id = t.club_a),
    rank_b = (select position from cup_league_phase where league_code = t.cup_code and season = t.season and team_id = t.club_b)
  from staged s where s.tie_id = t.tie_id;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

revoke all on function refresh_cup_bracket(text) from public, anon, authenticated;
grant execute on function refresh_cup_bracket(text) to service_role;

-- Tien trinh tung doi trong cup: dang o league phase / cho play-off / cho vong 16 / dang da / di tiep / bi loai
drop view if exists v_cup_progress;
create view v_cup_progress as
with last_tie as (
  select distinct on (cup_code, season, club) cup_code, season, club, stage, status, advanced_club_id, leg1_kickoff
  from (
    select cup_code, season, club_a as club, stage, status, advanced_club_id, leg1_kickoff from knockout_ties
    union all select cup_code, season, club_b, stage, status, advanced_club_id, leg1_kickoff from knockout_ties
  ) x
  order by cup_code, season, club, leg1_kickoff desc
)
select cp.league_code as cup_code, cp.season, cp.team_id as club_id, cp.position as league_phase_rank, cp.zone, cp.phase_complete,
       lt.stage as last_stage,
       case
         when not coalesce(cp.phase_complete, false) then 'LEAGUE_PHASE'
         when lt.club is null and cp.zone = 'OUT' then 'OUT'
         when lt.club is null and cp.zone = 'DIRECT_R16' then 'WAIT_R16'
         when lt.club is null then 'WAIT_PLAYOFF'
         when lt.status = 'decided' and lt.advanced_club_id = cp.team_id then 'THROUGH_' || lt.stage
         when lt.status = 'decided' then 'OUT'
         else 'PLAYING_' || lt.stage
       end as progress
from cup_league_phase cp
left join last_tie lt on lt.cup_code = cp.league_code and lt.season = cp.season and lt.club = cp.team_id;
revoke all on v_cup_progress from anon, authenticated;
grant select on v_cup_progress to service_role;

select refresh_cup_bracket();
