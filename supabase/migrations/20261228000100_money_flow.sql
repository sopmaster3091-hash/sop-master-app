-- Moc dong tien GD1 / trong ngay; moneyway them Tai/Xiu 2.5. Da chay tren Supabase ngay 27/12/2026; chay lai khong loi.
alter table odds_snapshots drop constraint if exists odds_snapshots_stage_check;
alter table odds_snapshots add constraint odds_snapshots_stage_check check (stage in ('OPENING','G1','DAY','T3H','T2H','T1H','T30M','CLOSING'));
alter table extra_odds_snapshots drop constraint if exists extra_odds_snapshots_stage_check;
alter table extra_odds_snapshots add constraint extra_odds_snapshots_stage_check check (stage in ('G1','T3H','T2H'));
alter table moneyway_snapshots drop constraint if exists moneyway_snapshots_stage_check;
alter table moneyway_snapshots add constraint moneyway_snapshots_stage_check check (stage in ('G1','DAY','T3H','T2H'));
alter table moneyway_snapshots add column if not exists pct_over numeric check (pct_over between 0 and 1);
alter table moneyway_snapshots add column if not exists pct_under numeric check (pct_under between 0 and 1);
alter table moneyway_snapshots add column if not exists total_ou numeric check (total_ou >= 0);
