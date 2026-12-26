-- team_corner_history: san nha/san khach va ban thang/thua cua tran (da chay tren Supabase 24/12; chay lai an toan).
alter table team_corner_history add column if not exists is_home boolean;
alter table team_corner_history add column if not exists goals_for smallint;
alter table team_corner_history add column if not exists goals_against smallint;
