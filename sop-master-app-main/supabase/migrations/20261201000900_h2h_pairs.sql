/*
# Migration v2.6: luu lich su doi dau theo cap CLB (H2H)
- Moi cap CLB mot dong (pair_key = hai ma CLB xep ABC, noi bang "|"), toi da 5 tran gan nhat, moi nhat truoc.
- Lan dau gap cap do: GD1 lay 5 tran tu nguon (source = "api+results"). Tu do ve sau GD1 chi doc tu day, khong goi nguon nua;
  GD4b them ket qua moi ngay khi tran ket thuc.
- Chay lai khong loi. Khong cap quyen cho khach: chi may chu (service_role) doc ghi; giao dien doc qua cot h2h_history cua view.
*/
create table if not exists h2h_pairs (
  pair_key text primary key,
  items jsonb not null default '[]'::jsonb,
  source text not null default 'results',
  updated_at timestamptz default now()
);
alter table h2h_pairs enable row level security;
grant all on h2h_pairs to service_role;
