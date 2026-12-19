# SopMaster – Bản hợp nhất GĐ1 → GĐ4b (16/12/2026)

Kết quả: **240/240 test đạt** (`npm test`, Node 22, không cần cài thư viện).

## 1. Nguồn gốc từng lớp

| Lớp | Lấy từ | Nội dung |
|---|---|---|
| Nền | `sop-master-app-gd4a-merged` | Pipeline GĐ1–GĐ4a: BXH, suất châu Âu, knockout/play-off cúp, phút thi đấu, H2H SportAPI |
| GĐ1 mở rộng | `tonghop` | xG 10 trận (CT1), Dixon-Coles rho (`DC_RHO`), CT3 H2H 3 chiều, CT5 SP_Edge, CT10 CCRI, bảng `coach_tenures`, backtest rho |
| GĐ2 | `Gd2` | Động lực bối cảnh CT6, kiểm tra lực lượng (chấn thương) cho bẫy odds R5, ngưỡng bẫy 0,06 |
| GĐ3 | `GD3.zip` | `g3inputs`, `liveDispatch` (Worker gọi GitHub Actions), cầu dao G3C T-15, engine/context mới |
| GĐ4b | `Gd4b` | Khóa E-17, ROI %, nhãn bẫy odds trong audit, backtest 100 trận, `mo-khoa-e17` |
| Workflow | `van-hanh.yml` hợp nhất | Có thêm tác vụ `mo-khoa-e17`, `chay-backtest`, biến `DC_RHO` |

## 2. Các quyết định (đã chốt 17/12/2026)

1. **CT6 chạy ở cả GĐ2/3 và GĐ4a.** GĐ4a ghi đè BXH sau mỗi kết quả, GĐ2/3 tính lại từ bảng mới. Bảng cúp hoặc cache thiếu trận thì cộng trận mới lên bảng đã lưu.
2. **H2H**: SportAPI là chính, LiveScore bổ sung khi cặp còn dưới 5 trận (lọc 3 năm). Đường dẫn H2H của LiveScore **chưa kiểm chứng** trên máy chủ thật.
3. **Thứ tự GĐ1**: H2H điền trước, rồi mới tính xác suất.
4. **API-Football** không còn trong pipeline; `test/legacySource.ts` chỉ để test.
5. **Migration**: 1100 g4a_standings, 1200 euro_spots, 1300, 1400, 1500 g3c_breaker, 1600 e17_lock, 1700 coach_tenures, seed BXH 1800.
6. `DC_RHO` mặc định −0,1, **chưa kiểm chứng**; chạy `scripts/backtest-rho.ts` rồi đặt biến repo.

## 3. Triển khai
1. Chạy tác vụ `nap-co-so-du-lieu` (psql lần lượt theo tên file).
2. Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_DB_URL`, `FOOTBALL_DATA_TOKEN`; Worker: `GH_DISPATCH_TOKEN`; tùy chọn `DC_RHO`.
3. BXH đủ 8 giải (gồm C1/C2/C3) đã có trong seed 1800; sau đó GĐ4a tự cập nhật.

## 4. Chưa làm / rủi ro
- **Chưa chạy với khóa và dữ liệu thật**: toàn bộ kiểm thử dùng nguồn giả lập.
- Không có mã giả lập dấu vân tay TLS để vượt chặn bot; nếu một nguồn chặn, cần nguồn khác hoặc API chính thức.
- `fakeApiFootball` và `legacySource` chỉ để test; có thể xóa khi viết lại test theo nguồn miễn phí.
