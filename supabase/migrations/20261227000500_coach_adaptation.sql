create table if not exists public.coach_adaptation(
  match_id text not null, club_id text not null, match_date date not null, label text not null,
  sub_minute int not null, diff_at_sub int not null, diff_final int not null, man_down boolean not null default false,
  primary key (match_id, club_id));
alter table public.coach_adaptation enable row level security;
grant select, insert, update, delete on public.coach_adaptation to service_role;
