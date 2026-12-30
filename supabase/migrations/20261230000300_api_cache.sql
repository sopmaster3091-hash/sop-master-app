-- Luu danh sach doi/loai keo/giai cua OddsPapi giua cac luot chay de do ton request.
create table if not exists api_cache (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
alter table api_cache enable row level security;
grant select, insert, update on api_cache to service_role;
