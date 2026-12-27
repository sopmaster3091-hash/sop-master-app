-- Ho so theo HLV (khong theo CLB): HLV sang CLB khac trong CSDL thi dung lai, khoi nhap/cao lai.
create table if not exists public.coach_profiles (
  coach_key text primary key,
  coach_name text not null,
  coach_nationality text,
  formation_start text,
  formation_build text,
  style_note text,
  ppda_baseline numeric,
  updated_at timestamptz default now()
);
alter table public.coach_profiles enable row level security;
grant all on public.coach_profiles to service_role;
