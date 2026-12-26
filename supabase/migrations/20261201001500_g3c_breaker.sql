/*
# Migration v2.5: mốc T-15 phút của GĐ3 (Circuit Breaker lớp 1)
Chạy SAU các file trước. Chạy lại không lỗi.
- scan_log.stage cho phép thêm 'G3C'.
*/
alter table scan_log drop constraint if exists scan_log_stage_check;
alter table scan_log add constraint scan_log_stage_check check (stage in ('G1','G2A','G2B','G3A','G3B','G3C','G4A','G4A_MIN','G4A_STATS','G4B'));
