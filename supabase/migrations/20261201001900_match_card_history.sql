/*
# The vang / the do / pham loi tung tran + ten trong tai (nguon FotMob) cho CCRI (Cong thuc 10).
Moi tran mot dong, khoa theo ma tran FotMob. Ghi lai cung tran bang upsert thi cap nhat, khong nhan doi. Chay lai file khong loi.
home/away la ten CLB chuan trong bang clubs.
*/
create table if not exists match_card_history (
  fotmob_match_id text primary key,
  league_code text not null,
  match_date date not null,
  home text not null,
  away text not null,
  referee text,
  hf smallint check (hf between 0 and 80),
  af smallint check (af between 0 and 80),
  hy smallint check (hy between 0 and 20),
  ay smallint check (ay between 0 and 20),
  hr smallint check (hr between 0 and 11),
  ar smallint check (ar between 0 and 11),
  updated_at timestamptz default now()
);
create index if not exists match_card_history_date_idx on match_card_history (match_date);
alter table match_card_history enable row level security;
grant all on match_card_history to service_role;
