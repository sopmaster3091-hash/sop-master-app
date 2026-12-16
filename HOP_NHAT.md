# SopMaster – Bản hợp nhất GĐ1 → GĐ4b (16/12/2026)

Kết quả: **236/236 test đạt** (`npm test`, Node 22, không cần cài thư viện).

## 1. Nguồn gốc từng lớp

| Lớp | Lấy từ | Nội dung |
|---|---|---|
| Nền | `sop-master-app-gd4a-merged` | Pipeline GĐ1–GĐ4a: BXH, suất châu Âu, knockout/play-off cúp, phút thi đấu, H2H SportAPI |
| GĐ1 mở rộng | `tonghop` | xG 10 trận (CT1), Dixon-Coles rho (`DC_RHO`), CT3 H2H 3 chiều, CT5 SP_Edge, CT10 CCRI, bảng `coach_tenures`, backtest rho |
| GĐ2 | `Gd2` | Động lực bối cảnh CT6, kiểm tra lực lượng (chấn thương) cho bẫy odds R5, ngưỡng bẫy 0,06 |
| GĐ3 | `GD3.zip` | `g3inputs`, `liveDispatch` (Worker gọi GitHub Actions), cầu dao G3C T-15, engine/context mới |
| GĐ4b | `Gd4b` | Khóa E-17, ROI %, nhãn bẫy odds trong audit, backtest 100 trận, `mo-khoa-e17` |
| Workflow | `van-hanh.yml` hợp nhất | Có thêm tác vụ `mo-khoa-e17`, `chay-backtest`, biến `DC_RHO` |

## 2. Các quyết định khi ghép (cần bạn xác nhận)

1. **CT6 có hai cách làm** (gd4a ghi `live_standings_triggers`, Gd2/GD3 tính lúc quét). Giữ cách của Gd2/GD3 làm nơi tiêu thụ; BXH do GĐ4a ghi vào `league_standings` / `cup_league_phase` rồi `standingsFor()` đọc lại. `played`/`totalMatches` thành tùy chọn để GĐ4a vẫn gọi được.
2. **H2H**: giữ bản gd4a (SportAPI, lọc 3 năm); bỏ nhánh LiveScore của `tonghop`. CT3 nối vào qua `h2hContextFor`.
3. **Thứ tự GĐ1**: H2H điền trước, rồi mới tính xác suất (vì CT3 cần H2H).
4. **API-Football** không còn trong pipeline; chỉ còn `test/legacySource.ts` làm nguồn giả lập cho test.
5. **Migration đánh lại số** để không trùng: 1100 g4a_standings, 1200 euro_spots, 1300, 1400, **1500 g3c_breaker, 1600 e17_lock, 1700 coach_tenures**, seed BXH **1800**.
6. `DC_RHO` mặc định −0,1 là giá trị phổ biến, **chưa kiểm chứng** trên dữ liệu giải; chạy `scripts/backtest-rho.ts` rồi đặt biến repo.

## 3. Triển khai
1. Chạy tác vụ `nap-co-so-du-lieu` (psql lần lượt theo tên file).
2. Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_DB_URL`, `FOOTBALL_DATA_TOKEN`; Worker: `GH_DISPATCH_TOKEN`; tùy chọn `DC_RHO`.
3. Cúp (C1/C2/C3) vẫn phải nạp BXH tay bằng `scripts/load-standings.ts`.

## 4. Chưa làm / rủi ro
- **Chưa chạy với khóa và dữ liệu thật**: toàn bộ kiểm thử dùng nguồn giả lập.
- Không có mã giả lập dấu vân tay TLS để vượt chặn bot; nếu một nguồn chặn, cần nguồn khác hoặc API chính thức.
- `fakeApiFootball` và `legacySource` chỉ để test; có thể xóa khi viết lại test theo nguồn miễn phí.
- GĐ3 gốc dựa trên `gd3_2_.zip` (không có trong bản tải lên); đã ghép phần khác biệt, nên nếu `gd3_2_` có file riêng chưa nằm trong GD3.zip thì bản này chưa có.
