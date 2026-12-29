create table if not exists public.player_unavailability(
  match_id text not null, match_date date not null, club_id text not null, player_id text not null, player_name text not null,
  type text, expected_return text, source text not null default 'fotmob', fetched_at timestamptz not null default now(),
  primary key (match_id, club_id, player_id));
alter table public.player_unavailability enable row level security;
grant select, insert, update, delete on public.player_unavailability to service_role;
