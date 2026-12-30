-- Ghi chu AI (tin vang nguoi, giai thich keo). Chi hien thi, khong dung de tinh keo. Chay lai an toan.
create table if not exists ai_notes (
  match_id text not null,
  kind text not null check (kind in ('tin','giai_thich')),
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (match_id, kind)
);
alter table ai_notes enable row level security;
revoke all on ai_notes from anon, authenticated;
grant all on ai_notes to service_role;
