# SOP Master

Worker Cloudflare (giao diện + API chỉ đọc), Supabase (dữ liệu), GitHub Actions (chạy các giai đoạn).

## Giai đoạn
- **GĐ1** (06:00 GMT+7): lịch, xác suất, kèo mở cửa, góc/thẻ.
- **GĐ2 / GĐ3** (mỗi 15 phút): theo dõi kèo; đội hình, Tầng 1-4, chốt phiếu.
- **GĐ4a** (Worker): tỷ số, tất toán. **GĐ4b** (05:30 GMT+7): kiểm toán.
- Cửa sổ vận hành: 16:30 đến 04:00 sáng hôm sau, giờ Việt Nam.

## Nguồn dữ liệu
Lịch/BXH: football-data.org, LiveScore. Kèo: BongdaInfo, ESPN. H2H/đội hình: SportAPI, LiveScore. xG/Elo: FotMob, ClubElo. Góc: football-data.co.uk, kqbd.mobi. Thẻ: OddsPapi, The Odds API. Thời tiết: Open-Meteo, dự phòng FotMob.

## Triển khai
1. Tải `sop-master-app.zip` lên gốc repo, chạy Actions → `giai-nen-zip`. Workflow trong `.github/` phải sửa tay trên GitHub.
2. Chạy `nap-co-so-du-lieu` (cần secret `SUPABASE_DB_URL`).
3. Secrets GitHub: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `FOOTBALL_DATA_TOKEN`, `SPORTAPI_KEY`; tùy chọn `ODDSPAPI_KEY`, `ODDS_API_KEY`, `MAIL_USERNAME`, `MAIL_PASSWORD`.
4. Worker Cloudflare: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `FOOTBALL_DATA_TOKEN`, `SPORTAPI_KEY`, `GH_DISPATCH_TOKEN`.

Kiểm thử: `npm test` (Node 22). Kèo góc, thẻ: xem `extra/README.md`.

## Quy ước cần nhớ
- Thiếu dữ liệu thì để trống, không điền thay.
- Tỷ số tất toán là 90 phút. Dòng đã chốt không bị ghi đè.
