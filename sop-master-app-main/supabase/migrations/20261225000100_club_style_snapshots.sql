-- Anh chup loi choi CLB hang thang (scripts/theo-doi-phong-cach.ts). Chay lai an toan.
create table if not exists club_style_snapshots (
  club_id text not null,
  snapshot_month date not null,
  games smallint not null,
  corners_for numeric(5,2) not null,
  corners_against numeric(5,2) not null,
  goal_diff numeric(5,2),
  flags jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (club_id, snapshot_month)
);
alter table club_style_snapshots enable row level security;
revoke all on club_style_snapshots from anon, authenticated;
grant all on club_style_snapshots to service_role;
