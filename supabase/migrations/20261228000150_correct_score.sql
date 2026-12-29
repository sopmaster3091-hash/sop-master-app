-- Tang 4 ty so chinh xac: bang gia ty so + cot keo da chon. Chay lai khong loi.
create table if not exists correct_score_odds (
  id bigint generated always as identity primary key,
  match_id text not null references baseline_scans(match_id) on delete cascade,
  source text not null,
  captured_at timestamptz not null default now(),
  total_matched numeric check (total_matched >= 0),
  scores jsonb not null,
  raw jsonb,
  unique (match_id, source)
);
alter table correct_score_odds enable row level security;
grant select, insert, update, delete on correct_score_odds to service_role;
alter table lockin_executions add column if not exists tier4_score_code_odds_stakes jsonb;

do $$
declare d text := pg_get_viewdef('public.v_public_matches'::regclass, true);
begin
  if position('tier4_score_code_odds_stakes' in d) = 0 then
    d := regexp_replace(rtrim(d, ';'), '\s+FROM baseline_scans b', ', l.tier4_score_code_odds_stakes FROM baseline_scans b');
    execute 'create or replace view public.v_public_matches as ' || d;
  end if;
end $$;
notify pgrst, 'reload schema';
