/*
# Dong tien (moneyway) 1X2: % tien khop theo cua va tong tien khop, 2 moc T3H/T2H cung nhip voi GD2. Chay trong SQL Editor; chay lai an toan.
- pct_*: ty trong 0..1 (tong ~1). total_matched: tong tien khop theo don vi cua nguon (vd GBP tren Betfair) - phai co tong moi tin ty le.
- source: ten nguon (de doi nguon sau nay khong lam hong lich su). raw: dong goc cua nguon de doi chieu.
- Chi 1X2. Chap, Tai/Xiu, goc, the khong co dong tien that, van chi theo doi dich chuyen gia.
*/
create table if not exists moneyway_snapshots (
  id bigint generated always as identity primary key,
  match_id text not null references baseline_scans(match_id) on delete cascade,
  stage text not null check (stage in ('T3H','T2H')),
  source text not null,
  captured_at timestamptz not null default now(),
  total_matched numeric check (total_matched >= 0),
  pct_home numeric check (pct_home between 0 and 1),
  pct_draw numeric check (pct_draw between 0 and 1),
  pct_away numeric check (pct_away between 0 and 1),
  raw jsonb,
  unique (match_id, stage, source)
);
create index if not exists moneyway_snapshots_match_idx on moneyway_snapshots (match_id);
alter table moneyway_snapshots enable row level security;

grant all on moneyway_snapshots to service_role;
