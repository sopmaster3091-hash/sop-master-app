/*
# Migration v2.7: khoa E-17 + don vi ROI
- system_flags: co he thong. Dong 'E17_LOCK' active=true thi GD3 ngung phat tin hieu moi (chi tat toan ve cu).
  Mo khoa bang tac vu tay "mo-khoa-e17" tren GitHub: dat active=false, ghi cleared_at; GD4b chi dem chuoi L-02
  tu SAU moc cleared_at.
- closed_loop_audits.roi_unit: 'pct' = roi_match dang %. Dong cu (roi_unit null) da luu san dang % -> chi gan nhan, KHONG nhan 100.
Chay lai khong loi, khong nhan doi. CHAY FILE NAY TRUOC KHI CHAY GD4b BAN MOI.
*/
create table if not exists system_flags (
  flag text primary key,
  active boolean not null default false,
  reason text,
  details jsonb,
  set_at timestamptz,
  cleared_at timestamptz,
  cleared_by text
);
alter table system_flags enable row level security;
grant all on system_flags to service_role;

alter table closed_loop_audits add column if not exists roi_unit text;
update closed_loop_audits set roi_unit = 'pct' where roi_unit is null and roi_match is not null;
