/*
# Migration v2.3: cap quyen cho khoa server (service_role)
Du an Supabase moi co the khong tu cap quyen tren bang moi qua Data API. Cap ro rang cho service_role.
Khach (anon) van KHONG co quyen tren bang goc, chi doc cac view v_public_*.
*/
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
grant select on v_public_matches, v_public_clubs, v_public_club_players to anon, authenticated;
