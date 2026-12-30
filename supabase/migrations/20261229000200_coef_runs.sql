-- He so vang nguoi tu hoc, chi dung khi chu duyet (applied). id = so khoi 100 tran kiem toan. Chay lai an toan.
create table if not exists coef_runs (
  id bigint primary key,
  cutoff timestamptz not null,
  audited integer not null,
  applied boolean not null default false,
  status text not null default 'khong_doi' check (status in ('cho_duyet','da_duyet','tu_choi','bo_qua','khong_doi')),
  token text,
  coefs jsonb not null,
  report text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table coef_runs enable row level security;
revoke all on coef_runs from anon, authenticated;
grant all on coef_runs to service_role;
