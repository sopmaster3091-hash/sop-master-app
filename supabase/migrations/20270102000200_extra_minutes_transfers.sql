create table if not exists public.player_extra_minutes (
  fm_player_id bigint not null, fm_match_id bigint not null,
  club_id text not null references public.clubs(club_id), player_id text not null, player_name text not null,
  match_date date not null, minutes_played integer not null check (minutes_played between 1 and 130),
  competition_kind text not null, team_name text, league_name text, fetched_at timestamptz not null default now(),
  primary key (fm_player_id, fm_match_id));
create index if not exists player_extra_minutes_club on public.player_extra_minutes (club_id, match_date);
create table if not exists public.player_transfers (
  fm_player_id bigint not null, club_id text not null references public.clubs(club_id),
  direction text not null check (direction in ('in','out')), effective_date date not null,
  player_name text not null, other_team text, other_club_id text, on_loan boolean not null default false,
  found_at timestamptz not null default now(),
  primary key (fm_player_id, club_id, direction, effective_date));
alter table public.player_extra_minutes enable row level security;
alter table public.player_transfers enable row level security;
