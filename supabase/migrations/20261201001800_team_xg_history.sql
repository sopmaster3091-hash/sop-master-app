/*
# xG tung tran cua tung CLB (buoc 1 ghi vao day, GD1 doc ra). Moi tran 2 dong: moi doi mot dong.
Ghi lai cung (team, match_date) bang upsert thi cap nhat, khong nhan doi. Chay lai file khong loi.
*/
create table if not exists team_xg_history (
  team text not null,
  match_date date not null,
  opponent text not null,
  xg numeric not null check (xg between 0 and 10),
  xga numeric not null check (xga between 0 and 10),
  sp_xg numeric check (sp_xg between 0 and 10),    -- xG bong chet (tuy chon)
  sp_xga numeric check (sp_xga between 0 and 10),
  updated_at timestamptz default now(),
  primary key (team, match_date)
);
alter table team_xg_history enable row level security;
grant all on team_xg_history to service_role;
