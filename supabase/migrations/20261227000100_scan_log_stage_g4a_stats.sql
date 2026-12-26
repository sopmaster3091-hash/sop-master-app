-- stats4a (the/goc) ghi stage "G4A_STATS" nhung rang buoc chua cho phep -> loi 23514, ca luot quet dung som.
alter table public.scan_log drop constraint if exists scan_log_stage_check;
alter table public.scan_log add constraint scan_log_stage_check check (stage = any (array['G1','G2A','G2B','G3A','G3B','G3C','G4A','G4A_MIN','G4A_STATS','G4B']));
