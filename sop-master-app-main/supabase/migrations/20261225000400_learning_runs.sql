-- Ket qua tu hoc hang ngay (scripts/tu-hoc.ts). Chay lai an toan.
create table if not exists learning_runs (
  run_date date primary key,
  formulas jsonb not null,
  markets jsonb not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table learning_runs enable row level security;
revoke all on learning_runs from anon, authenticated;
grant all on learning_runs to service_role;
