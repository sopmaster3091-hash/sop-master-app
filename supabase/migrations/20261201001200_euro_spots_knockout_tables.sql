-- ============================================================================
-- BUOC 1 (chay TRUOC): tao bang suat C1/C2/C3, nhanh loai truc tiep (luot di + luot ve), doi vo dich cup chau Au.
-- Chay lai nhieu lan van an toan (create if not exists, seed co on conflict do nothing).
-- Buoc 2 (chay SAU): 20261201001300_refresh_knockout_ties.sql
-- ============================================================================

-- ---- Suat chau Au theo hang giai trong nuoc, theo mua ----
create table if not exists euro_spots (
  league_code text not null check (league_code in ('EPL','LALIGA','SERIE_A','BUNDESLIGA','LIGUE_1')),
  season text not null,                       -- dung khoa mua cua he thong, vd '2026' = mua 2026-27
  c1_spots int not null check (c1_spots between 0 and 8),     -- so hang vao thang C1 (gom suat thanh tich chau Au EPS neu co)
  euro_spots int not null check (euro_spots between 0 and 8), -- so hang ngay sau do vao C2/C3 theo hang
  eps_extra boolean not null default false,   -- true neu suat C1 cuoi cung la suat thanh tich chau Au (con phu thuoc he so UEFA)
  verified boolean not null default false,    -- da doi chieu nguon chinh thuc chua
  source text,
  notes text,
  updated_at timestamptz default now(),
  primary key (league_code, season)
);

-- Gia tri khoi dau (tra cuu UEFA / bao chi 12/2026). Muc 'verified = false' la mac dinh chua xac minh: sua bang UPDATE khi co nguon.
insert into euro_spots (league_code, season, c1_spots, euro_spots, eps_extra, verified, source, notes) values
  ('EPL',        '2026', 5, 2, true,  true,  'uefa.com / skysports / premierleague.com', 'Anh dan dau he so: hang 5 vao C1 (EPS, chot cuoi mua). Hang 6-7 vao C2. Suat C3 den tu cup lien doan.'),
  ('LALIGA',     '2026', 4, 3, false, false, 'uefa.com (C1)',                            'C1: 4 suat, co the +1 neu Tay Ban Nha vao top 2 he so mua nay. C2/C3 = 3 la mac dinh chua xac minh.'),
  ('SERIE_A',    '2026', 4, 3, false, false, 'uefa.com (C1)',                            'C2/C3 = 3 la mac dinh chua xac minh.'),
  ('BUNDESLIGA', '2026', 4, 3, false, false, 'uefa.com (C1)',                            'C2/C3 = 3 la mac dinh chua xac minh.'),
  ('LIGUE_1',    '2026', 3, 3, false, true,  'ligue1.com / uefa.com',                    'C1: 3 suat tu dong (hang 4 vao vong loai). Hang 5-6 vao C2, hang 7 vao play-off C3.')
on conflict (league_code, season) do nothing;

-- ---- Nhanh loai truc tiep cua C1/C2/C3: moi dong la mot cap dau (hai luot hoac mot tran) ----
create table if not exists knockout_ties (
  tie_id text primary key,                    -- <cup>_<mua>_<ngay luot di YYYYMMDD>_<clubA>_<clubB>
  cup_code text not null check (cup_code in ('C1','C2','C3')),
  season text not null,
  club_a text not null,                       -- chu nha luot di (hoac chu nha tran duy nhat)
  club_b text not null,
  -- luot di
  leg1_kickoff timestamptz not null,
  leg1_goals_a int, leg1_goals_b int,         -- ban thang 90 phut cua A va B o luot di
  -- luot ve (null neu tran duy nhat hoac chua da)
  leg2_kickoff timestamptz,
  leg2_goals_a int, leg2_goals_b int,         -- 90 phut
  leg2_et_goals_a int, leg2_et_goals_b int,   -- het hiep phu (neu co)
  decided_in text check (decided_in in ('AET','PEN')),
  pen_a int, pen_b int,
  agg_a int, agg_b int,                       -- tong ban thang (luot ve tinh them hiep phu), khong gom luan luu
  advanced_club_id text,                      -- CLB di tiep; null neu chua xac dinh
  status text not null check (status in ('pending_leg2','decided','undetermined')),
  -- tran cuoi cung cua cap (de gan advanced_club_id vao fixtures_cache)
  last_kickoff timestamptz not null, last_home text not null, last_away text not null,
  updated_at timestamptz default now()
);
create index if not exists idx_ko_ties_cup on knockout_ties (cup_code, season, leg1_kickoff);

-- ---- Doi vo dich cup chau Au mua nay (de dieu chinh suat mua sau) ----
create table if not exists euro_cup_winners (
  cup_code text not null check (cup_code in ('C1','C2','C3')),
  season text not null,
  winner_club_id text not null,
  entry_tier text not null check (entry_tier in ('C1','EURO')),   -- vo dich C1/C2 -> vao C1; vo dich C3 -> vao C2
  decided_at timestamptz,
  updated_at timestamptz default now(),
  primary key (cup_code, season)
);

alter table euro_spots enable row level security;
alter table knockout_ties enable row level security;
alter table euro_cup_winners enable row level security;
revoke all on euro_spots, knockout_ties, euro_cup_winners from anon, authenticated;
grant all on euro_spots, knockout_ties, euro_cup_winners to service_role;
