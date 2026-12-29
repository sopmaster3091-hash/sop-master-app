-- Kết quả lãi/lỗ của kèo tỷ số Tầng 4 (đơn lẻ). Có cột riêng để thống kê riêng (ô "Lãi/lỗ tỷ số", "Tỷ số có lãi"); đã CỘNG vào net_pnl_coin của trận,
-- nhưng không nằm trong tier4_result_pnl (phần chia từ vé xiên) nên chạy lại kiểm toán không cộng hai lần. ROI, nguyên nhân thua và tỷ lệ "kèo có lãi" chỉ tính Tầng 1+2. Chạy lại không lỗi.
alter table closed_loop_audits add column if not exists tier4_score_result_pnl numeric;

do $$
declare d text := pg_get_viewdef('public.v_public_matches'::regclass, true);
begin
  if position('tier4_score_result_pnl' in d) = 0 then
    d := regexp_replace(rtrim(d, ';'), '\s+FROM baseline_scans b', ', a.tier4_score_result_pnl FROM baseline_scans b');
    execute 'create or replace view public.v_public_matches as ' || d;
  end if;
end $$;
notify pgrst, 'reload schema';
