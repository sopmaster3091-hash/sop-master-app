/*
# Migration v2.7: lich su nhiem ky HLV (nen cho Cong thuc 3, chieu 2 va chieu 3)
- Moi dong = mot nhiem ky cua mot HLV tai mot CLB. end_date de trong = dang cam quan.
- Chieu 2 (HLV vs HLV tai CLB hien tai) dung cac nhiem ky dang mo; chieu 3 (ca su nghiep) ghep nhieu nhiem ky cua cung mot HLV (coach_key) voi ket qua cac tran.
- coach_key: dinh danh on dinh cua HLV (slug ten khong dau, vd "pep-guardiola") de ghep nhiem ky o cac CLB khac nhau.
- Bang chi tao khung, CHUA nap du lieu. Chay lai khong loi. Khong cap quyen cho khach: chi may chu (service_role) doc ghi.
*/
create table if not exists coach_tenures (
  id bigserial primary key,
  club_id text not null references clubs(club_id) on delete cascade,
  coach_key text not null,
  coach_name text not null,
  start_date date not null,
  end_date date,
  source text not null default 'manual',
  updated_at timestamptz default now(),
  constraint coach_tenures_dates check (end_date is null or end_date >= start_date),
  constraint coach_tenures_uniq unique (club_id, coach_key, start_date)
);
create index if not exists coach_tenures_club_idx on coach_tenures (club_id, start_date);
create index if not exists coach_tenures_coach_idx on coach_tenures (coach_key);
alter table coach_tenures enable row level security;
grant all on coach_tenures to service_role;
grant usage, select on sequence coach_tenures_id_seq to service_role;
