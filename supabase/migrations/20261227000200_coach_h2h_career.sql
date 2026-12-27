-- Doi dau HLV ca su nghiep (engine/h2h3d.ts, chieu 3). Bang da co tren Supabase; file nay de dung lai DB khong bi thieu.
create table if not exists public.coach_h2h_career (
  id bigserial primary key,
  coach_a_key text not null,
  coach_b_key text not null,
  coach_a_name text,
  coach_b_name text,
  a_wins integer not null default 0,
  draws integer not null default 0,
  b_wins integer not null default 0,
  source text not null default 'manual',
  as_of date,
  updated_at timestamptz default now(),
  unique (coach_a_key, coach_b_key),
  check (coach_a_key < coach_b_key),
  check (a_wins >= 0 and draws >= 0 and b_wins >= 0)
);
alter table public.coach_h2h_career enable row level security;
grant all on public.coach_h2h_career to service_role;
grant usage, select on sequence public.coach_h2h_career_id_seq to service_role;
