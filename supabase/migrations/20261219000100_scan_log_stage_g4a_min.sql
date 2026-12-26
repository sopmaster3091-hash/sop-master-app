-- Worker (job results) ghi stage "G4A_MIN" (phut thi dau) vao scan_log nhung rang buoc cu chi cho 8 stage -> loi 23514, job dung som, 20 tran ton.
alter table public.scan_log drop constraint if exists scan_log_stage_check;
alter table public.scan_log add constraint scan_log_stage_check check (stage = any (array['G1','G2A','G2B','G3A','G3B','G3C','G4A','G4A_MIN','G4A_STATS','G4B']));
