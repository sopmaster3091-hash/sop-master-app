# Kèo góc + thẻ phạt

Chấp châu Á và Tài/Xỉu cho góc và thẻ, đủ GĐ1, GĐ2, GĐ3 và tất toán. Công thức giống kèo bàn thắng: bỏ biên, p_cuối = 0,30 mô hình + 0,70 thị trường, Edge = p_cuối − p_thị trường, cổng Edge 3%/2%, sàn odds 1.85/1.75.

| File | Giai đoạn | Việc làm |
| --- | --- | --- |
| `cornersCards.ts` | lõi | ma trận đếm (Poisson / binomial âm), sinh ứng viên Chấp + Tài/Xỉu |
| `history.ts` | GĐ1 | đọc HC/AC từ CSV football-data, lịch sử góc từng đội, kỳ vọng góc và thẻ mỗi trận (thiếu dữ liệu thì null kèm lý do) |
| `extraOdds.ts` | GĐ2 | đọc giá góc/thẻ dán tay từ SBOBET/Saba |
| `tracking.ts` | GĐ2 | dòng lưu snapshot T3H/T2H, tín hiệu biến động, Edge theo từng dòng |
| `lockin.ts` | GĐ3 | ghép ứng viên vào `assignTiers`, nhãn E-08, xem xét Tài góc theo SP_Edge |
| `kqbdCorners.ts` | GĐ2 | lấy TỰ ĐỘNG Chấp góc + Tài/Xỉu góc từ kqbd.mobi/keo-bong-da (giá HK đổi sang thập phân), ghép trận theo giờ GMT+7 + tên hai đội |
| `settle.ts` | tất toán | tất toán theo số góc/thẻ thật (dùng lại `settleBet`) |
| `supabase/migrations/20261201002100_corner_card.sql` | DB | bảng `team_corner_history`, `extra_odds_snapshots` |

Kèo góc tự động: `fetchKqbdRows()` tải trang, `kqbdCornersFor(rows, {kickoffUtc, home:[...], away:[...]})` trả các dòng `ExtraLine` để đưa vào `snapshotRows` / `evaluateExtraTracking`. Lỗi mạng, trang bị chặn hoặc đổi cấu trúc thì ném lỗi, nơi gọi bỏ qua kèo góc của trận đó (không điền giá). Trang chỉ có kèo góc cả trận, không có kèo thẻ.

Kèo thẻ chưa có nguồn tự động đã kiểm chứng; hiện nhập tay (định dạng dưới đây).

Định dạng dán giá (mỗi dòng một kèo): `<goc|the> <chap|tx> <dòng> <giá1> <giá2> [nhà cái]`
Ví dụ: `goc tx 9/9.5 0.88 0.98` · `goc chap 0.5 0.92 0.94` · `the tx 4.5 1.90 1.90 Saba`
Chấp: số dương = nhà chấp, số âm = nhà được chấp (giống SBOBET/bongdaInfo). Giá HK/Malay hoặc thập phân đều được.

Chạy test: `node --experimental-strip-types --no-warnings --test extra/cornersCards.test.ts extra/pipeline.test.ts`

Quy tắc dòng gần dòng chính: mỗi thị trường chỉ xét các dòng cách dòng chính (dòng cân bằng nhất) không quá 1 (`MAX_LINE_GAP` trong `tracking.ts`). Dòng xa có giá lệch nặng (ví dụ Tài thẻ 2 giá 1.04/6.80 khi dòng chính là 4) làm bỏ biên bị méo nên bị loại.

Kèo thẻ chỉ dùng Tài/Xỉu (Total Cards); không có Chấp thẻ thì không sinh ứng viên Chấp thẻ. Nguồn nhập tay tham khảo: Oddspedia, tab Odds, mục Total Cards (chép dòng và giá của một nhà cái, ví dụ `the tx 4 1.82 1.86 Marathonbet`).

Cần bạn xác nhận / chưa hiệu chuẩn:
- Thẻ đỏ tính 1 hay 2 điểm trong "Tổng thẻ" của SBOBET/Saba (`CARD_RED_WEIGHT` trong `settle.ts`, mặc định 1).
- Hệ số sân nhà, độ phân tán (binomial âm) mặc định là 1 và Poisson thuần; cần backtest.
- Lịch sử góc chỉ có cho 5 giải VĐQG (CSV football-data). C1/C2/C3 chưa có nguồn nên kỳ vọng trả null.
- Giá góc/thẻ hiện nhập tay; chưa có nguồn tự động đã kiểm chứng.

## Kèo thẻ tự động (GĐ1)

`cardOddsApi.ts`: OddsPapi trước, The Odds API bù. Cần secret `ODDSPAPI_KEY` hoặc `ODDS_API_KEY`; không có thì bỏ qua kèo thẻ.
