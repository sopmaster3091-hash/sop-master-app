-- Keo goc/the luu them cac moc T-1h, T-30p, dong cua (giong keo chinh).
alter table extra_odds_snapshots drop constraint if exists extra_odds_snapshots_stage_check;
alter table extra_odds_snapshots add constraint extra_odds_snapshots_stage_check check (stage in ('G1','T3H','T2H','T1H','T30M','CLOSING'));
