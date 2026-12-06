# SOP Master: app (Worker + giao diện + đường ống dữ liệu GĐ1, GĐ4a)

## ĐƯỜNG ĐIỆN THOẠI (không cần máy tính, không cần dán SQL dài)

Ý tưởng: tải **một file ZIP** lên GitHub, rồi để GitHub tự giải nén và tự nạp cơ sở dữ liệu. Bạn chỉ cần bấm nút và dán vài khóa.

**P1. Supabase (project mới, gói Free).** supabase.com → New project → tên `sop-master`, vùng Singapore, đặt mật khẩu database (lưu lại), gói Free. Chờ project sẵn sàng.

**P2. Lấy 3 thứ từ Supabase** (mở bằng chế độ «Trang web cho máy tính» của trình duyệt nếu menu khó thấy):
1. **Chuỗi kết nối database, loại Session pooler**: nút **Connect** ở đầu trang → mục **Session pooler** → copy chuỗi dạng `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-...pooler.supabase.com:5432/postgres`, thay `[YOUR-PASSWORD]` bằng mật khẩu ở P1. (Phải là Session pooler vì GitHub chỉ dùng IPv4.)
2. **Project URL** và khóa **anon / publishable** (Project Settings → API).
3. Khóa **service_role / secret** (cùng trang). **Chỉ dán vào Secrets, không gửi cho ai.**

**P3. GitHub:** tạo repo **Private** tên `sop-master-app` (có tích «Add a README file» cho nhanh).

**P4. Tải ZIP lên repo:** trong repo bấm **Add file → Upload files**, chọn file `sop-master-app.zip` (đã tải về máy), bấm **Commit changes**. Tên file phải bắt đầu bằng `sop-master-app`.

**P5. Tạo file vận hành:** **Add file → Create new file**, ô tên gõ đúng `.github/workflows/van-hanh.yml`, dán nội dung file `van-hanh.yml` (mình gửi trong chat), bấm **Commit changes**.

**P6. Giải nén:** tab **Actions** → **SOP Master van hanh** → **Run workflow**, chọn `giai-nen-zip` → Run. Chờ xanh. Mong đợi: repo xuất hiện `src/`, `public/`, `supabase/`, `wrangler.toml`.

**P7. Nạp cơ sở dữ liệu:** Settings → Secrets and variables → Actions → New repository secret: `SUPABASE_DB_URL` = chuỗi ở P2.1. Rồi Actions → Run workflow, chọn `nap-co-so-du-lieu`. Mong đợi: nhật ký cuối in `league_config 8`, `clubs 166`, `club_players 4945`.

**P8. Cloudflare:** Workers & Pages → Create → Import a repository → chọn `sop-master-app` → Deploy. Sau đó làm Bước 3 và 4 bên dưới (Variables and Secrets).

---

Gói này có: giao diện 4 tab, API chỉ đọc, **và đường ống dữ liệu Bước 3a**: lấy lịch/kết quả từ football-data.org và API-Football, tính xác suất Poisson theo bàn thắng (GĐ1), ghi tỷ số thật và kết quả dự đoán (GĐ4a).
**Chưa có:** GĐ2 (kèo), GĐ3 (đội hình, Tầng, xiên), phút cầu thủ, xG thật, C2/C3 (Bước 3b). Chưa chạy với khóa thật nào.

## Đường máy tính (nếu có). Mỗi bước có «Mong đợi» để bạn tự kiểm.
Trên máy tính, cơ sở dữ liệu cũng nạp được bằng workflow `nap-co-so-du-lieu` như P7, không cần dán SQL.

### (Đường máy tính) Bước 1. Tạo repo GitHub riêng tư
1. github.com → **New repository** → tên `sop-master-app` → chọn **Private** → Create.
2. Giải nén ZIP. Trong repo bấm **Add file → Upload files**, kéo **toàn bộ nội dung thư mục `app/`** (các file `package.json`, `wrangler.toml`, thư mục `src`, `public`, `test`) vào, bấm **Commit changes**.
3. Mong đợi: trên trang repo thấy `wrangler.toml`, `src/`, `public/`, `engine/`, `scripts/`, `supabase/` và thư mục ẩn `.github/` ở cấp gốc (không nằm trong thư mục con). Nếu thiếu `.github/` (thư mục ẩn hay bị bỏ sót khi tải lên), bấm **Add file → Create new file**, gõ tên `.github/workflows/baseline.yml` và dán nội dung file cùng tên trong gói.

### Bước 2. Triển khai lên Cloudflare
1. dash.cloudflare.com → **Workers & Pages** → **Create** → chọn **Import a repository** (hoặc «Connect to Git»).
2. Chọn tài khoản GitHub, chọn repo `sop-master-app`. Tên Worker: `sop-master`. Giữ lệnh deploy mặc định (`npx wrangler deploy`). Bấm **Deploy**.
3. Chờ 1 đến 2 phút. Mong đợi: báo thành công, có địa chỉ dạng `https://sop-master.<tên-tài-khoản>.workers.dev`.

### Bước 3. Khai báo kết nối Supabase
1. Worker `sop-master` → **Settings** → **Variables and Secrets** → **Add**.
2. `SUPABASE_URL` (loại **Text**): Project URL của project Supabase **mới**.
3. `SUPABASE_ANON_KEY` (loại **Secret**): khóa **anon / publishable** (không phải service_role).
4. Bấm **Deploy** để áp dụng.
5. **Không** thêm khóa `service_role` ở bước này.

### Bước 4. Kiểm tra
1. Mở `https://…workers.dev/api/health`. Mong đợi: `{"ok":true,"today_gmt7":"…","has_supabase":true}`.
2. Mở `https://…workers.dev/`. Mong đợi: trang «SOP Master» có 4 tab và dòng «Chưa có trận nào cho ngày này.» (DB đang trống là đúng).
3. Nếu `has_supabase` là `false`: quay lại Bước 3. Nếu trang báo lỗi 502: kiểm tra đã chạy đủ 4 file SQL và khóa là anon (không phải service_role).

### Bước 5 (tùy chọn). Thử có dữ liệu giả để xem giao diện
Làm trong Supabase SQL Editor. Dòng này đánh dấu rõ là thử nghiệm, **xóa ngay sau khi xem**:
```sql
insert into baseline_scans (match_id, match_order, kickoff_time_gmt7, league_name, match_title, home_team, away_team, league_code,
  poisson_home_win_prob, poisson_draw_prob, poisson_away_win_prob, data_status, xg_source, match_date)
values ('29991231_EPL_test-a_test-b', 1, '2999-12-31T20:00:00+07:00', 'THU NGHIEM', 'Test A vs Test B', 'Test A', 'Test B', 'EPL',
  45.0, 27.0, 28.0, 'TEST - XOA SAU', 'goals_based', '2999-12-31');
```
Mở giao diện, chọn ngày 31/12/2999 để thấy thẻ trận. Xóa: `delete from baseline_scans where match_id = '29991231_EPL_test-a_test-b';`

## Bước 6. Bật đường ống dữ liệu (làm sau khi Bước 1 đến 4 chạy)
1. Cơ sở dữ liệu: file `20261201000400_pipeline_support.sql` (4 bảng: fixtures_cache, scan_log, api_usage, team_aliases_pending) đã nằm trong `supabase/` và được nạp cùng các file khác ở bước P7. Nếu làm đường máy tính, chạy tay trong SQL Editor.
2. Lấy **khóa nguồn dữ liệu**: (a) football-data.org đăng ký lấy token; (b) API-Football lấy API key (sau khi bạn gọi thử 1 lượt như ở Đặc tả 14.1). Có một trong hai là chạy được; có cả hai thì tự chuyển nguồn khi một bên lỗi.
3. Cloudflare Worker `sop-master` → Settings → Variables and Secrets, thêm **Secret**: `SUPABASE_SERVICE_KEY` (khóa service_role, **chỉ ở đây**), `FOOTBALL_DATA_TOKEN`, `API_FOOTBALL_KEY` (khóa nào chưa có thì bỏ qua).
4. GĐ1 chạy ở **GitHub Actions** (không bị giới hạn 10 ms CPU của gói Free): repo GitHub → Settings → Secrets and variables → Actions → New repository secret, thêm 4 secret cùng tên: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `FOOTBALL_DATA_TOKEN`, `API_FOOTBALL_KEY`.
5. Tab **Actions** → «SOP Master van hanh» → **Run workflow** → chọn `chay-gd1`. Mong đợi: chạy xong màu xanh, nhật ký in `baselines` và `withProbabilities` lớn hơn 0 nếu hôm nay có trận trong 24 giờ tới.
6. Kiểm tra trong Supabase: `select match_id, home_team, away_team, poisson_home_win_prob, poisson_draw_prob, poisson_away_win_prob, data_status from baseline_scans order by kickoff_time_gmt7;` Mỗi trận 3 xác suất cộng đúng 100.
7. Xem tên đội chưa ghép được: `select * from team_aliases_pending;`. Tên nào có ở đây thì trận đó bị bỏ qua. Ghép tay: `insert into team_aliases (alias, club_id, source) values ('<tên chuẩn hóa>', '<club_id>', 'manual');`, trong đó `<tên chuẩn hóa>` là tên viết thường, bỏ dấu, bỏ FC.
8. GĐ4a chạy tự động trong Worker mỗi 15 phút (cron mỗi phút). Sau khi một trận kết thúc khoảng 15 phút, trong `closed_loop_audits` có `ft_score_actual` và trong `prediction_outcomes` có kết quả 1X2.

## Kiểm thử trên máy tính (tùy chọn)
Cài Node 22+, trong thư mục `app/` chạy `npm test`. Mong đợi: **16 tests pass**.

## Giới hạn thật của gói này
- **Chưa chạy với bất kỳ khóa hay máy chủ thật nào** (máy mình không có mạng). 16 test dùng dữ liệu giả lập và đúng dạng JSON mà mình biết từ tài liệu của hai nguồn; dạng thật có thể lệch, nếu lệch bạn gửi nhật ký lỗi.
- **Xác suất GĐ1 là Poisson theo bàn thắng 10 đến 15 trận gần nhất** (có hiệu chỉnh đối thủ, trọng số 50/30/20), gắn `xg_source = goals_based`. Không phải xG thật. Theo quy tắc đã duyệt, trận loại này **không dùng Tầng 1**.
- **Giải cúp (C1)** chưa có xác suất vì thiếu Elo/xG để so sánh khác giải: trận vẫn được liệt kê, ghi `[THIEU DU LIEU - CAN BO SUNG THU CONG]`.
- **Giới hạn 10 ms CPU của Worker gói Free:** đo thô trên Node thấy một giải có thể tốn hơn mức đó, nên GĐ1 mặc định chạy ở GitHub Actions. Worker chỉ làm GĐ4a (nhẹ). Nếu GĐ4a báo lỗi vượt CPU trong nhật ký Worker, báo mình (cách xử lý: chia nhỏ hoặc nâng gói Workers trả phí).
- Ghép tên đội giữa nguồn dữ liệu và 166 CLB đã kiểm thử với khoảng 20 cách viết tên; tên lạ sẽ vào `team_aliases_pending` thay vì bị đoán.
- Football-data.org: bản Free chỉ phủ 5 giải VĐQG và C1; phải ghi nguồn «Football data provided by the Football-Data.org API» ở giao diện.
- `match_order` để trống ở GĐ1 (mỗi giải chạy một lượt riêng); giao diện xếp theo giờ đá.
- Giao diện chưa có đăng nhập, bảng xếp hạng, quảng cáo. Tab GĐ2 vẫn là chỗ giữ chỗ.
