> **Đã bỏ API-Football khỏi dự án.** Các đoạn cũ bên dưới nhắc API-Football, `API_FOOTBALL_KEY` hoặc `DATA_SOURCE` không còn hiệu lực.

# SOP Master: app (Worker + giao diện + đường ống dữ liệu GĐ1, GĐ2, GĐ3, GĐ4a, GĐ4b)

## ĐƯỜNG ĐIỆN THOẠI (không cần máy tính, không cần dán SQL dài)

Ý tưởng: tải **một file ZIP** lên GitHub, rồi để GitHub tự giải nén và tự nạp cơ sở dữ liệu. Bạn chỉ cần bấm nút và dán vài khóa.

**P1. Supabase (project mới, gói Free).** supabase.com → New project → tên `sop-master`, vùng Singapore, đặt mật khẩu database (lưu lại), gói Free. Chờ project sẵn sàng.

**P2. Lấy 3 thứ từ Supabase** (mở bằng chế độ «Trang web cho máy tính» của trình duyệt nếu menu khó thấy):
1. **Chuỗi kết nối database, loại Session pooler**: nút **Connect** ở đầu trang → mục **Session pooler** → copy chuỗi dạng `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-...pooler.supabase.com:5432/postgres`, thay `[YOUR-PASSWORD]` bằng mật khẩu ở P1. (Phải là Session pooler vì GitHub chỉ dùng IPv4.)
2. **Project URL** và khóa **anon / publishable** (Project Settings → API).
3. Khóa **service_role / secret** (cùng trang). **Chỉ dán vào Secrets, không gửi cho ai.**

**P3. GitHub:** tạo repo **Private** tên `sop-master-app` (có tích «Add a README file» cho nhanh).

**P4. Tải ZIP lên repo:** trong repo bấm **Add file → Upload files**, chọn file `sop-master-app.zip` (đã tải về máy), bấm **Commit changes**. Tên file nên đúng là `sop-master-app.zip`. Sau khi giải nén xong, workflow tự xóa file zip khỏi repo và tự xóa bản mã nguồn cũ (để file thừa như migration cũ không còn sót lại).

**P5. Tạo file vận hành:** **Add file → Create new file**, ô tên gõ đúng `.github/workflows/van-hanh.yml`, dán nội dung file `van-hanh.yml` (mình gửi trong chat), bấm **Commit changes**.

**P6. Giải nén:** tab **Actions** → **SOP Master van hanh** → **Run workflow**, chọn `giai-nen-zip` → Run. Chờ xanh. Mong đợi: repo xuất hiện `src/`, `public/`, `supabase/`, `wrangler.toml`.

**P7. Nạp cơ sở dữ liệu:** Settings → Secrets and variables → Actions → New repository secret: `SUPABASE_DB_URL` = chuỗi ở P2.1. Rồi Actions → Run workflow, chọn `nap-co-so-du-lieu`. Mong đợi: nhật ký cuối in `league_config 8`, `clubs 166`, `club_players 4945`.

**P8. Cloudflare:** Workers & Pages → Create → Import a repository → chọn `sop-master-app` → Deploy. Sau đó làm Bước 3 và 4 bên dưới (Variables and Secrets).


## NGUỒN DỮ LIỆU MIỄN PHÍ (DATA_SOURCE)

Biến repo `DATA_SOURCE` (Settings → Secrets and variables → Actions → **Variables**). Không đặt thì workflow dùng `free`; đặt `apifootball` để quay lại API-Football.

| Giai đoạn | Nguồn khi `free` | Cần khóa |
|---|---|---|
| GĐ1 lịch + xác suất | football-data.org (như cũ) | `FOOTBALL_DATA_TOKEN` |
| GĐ1 kèo mở cửa | ESPN (một nhà cái, thường DraftKings) | không |
| GĐ1 lịch sử đối đầu (nút H2H) | SportAPI, lần đầu gặp mỗi cặp CLB; sau đó đọc từ bảng `h2h_pairs` | `SPORTAPI_KEY` (không có thì để trống, không điền thay) |
| GĐ2 quét kèo | các cổng kèo chạy song song, gộp nhà cái (hiện có ESPN; thêm cổng mới chỉ cần cài giao diện `OddsFeed`) | không |
| GĐ3 đội hình | LiveScore và ESPN hỏi **song song**, ưu tiên LiveScore (đủ 11 người mỗi đội mới nhận; cả hai chưa đủ thì chờ lượt 15 phút sau) | không |
| GĐ4b kết quả, sự kiện, phút thi đấu | SportAPI | `SPORTAPI_KEY` |
| GĐ4b xG thật | LiveScore (thiếu thì để trống, giao diện ghi «xG sẽ cập nhật») | không |

Lưu ý: ESPN chỉ có **một** nhà cái, nên đồng thuận kèo (consensus) và tín hiệu dòng tiền yếu hơn bản nhiều nhà cái. Mã cầu thủ là «họ:số áo» để nhật ký phút thi đấu (GĐ4b, SportAPI) khớp với đội hình (GĐ3, LiveScore); đổi nguồn giữa chừng thì lịch sử phút thi đấu cũ không khớp.

**Chạy thử trên máy chủ thật, không ghi database:** Actions → Run workflow → `kiem-tra-nguon`. Log in ra: số trận LiveScore, số trận ESPN, số trận ghép được và có kèo, đội hình của 8 trận sắp đá, H2H của SportAPI. Chạy lúc còn khoảng 30 đến 60 phút trước giờ đá để thấy đội hình.


---

Gói này có: giao diện 4 tab, API chỉ đọc, và đường ống dữ liệu 4 giai đoạn:
- **GĐ1** (06:00 GMT+7 mỗi ngày): lịch từ football-data.org / API-Football, xác suất Poisson theo bàn thắng. Chỉ quét các trận trong **cửa sổ vận hành** (xem mục dưới) và ghi lịch sử đối đầu theo cặp CLB.
- **GĐ2** (mỗi 15 phút, chỉ quét khi có trận cách giờ đá 80 đến 195 phút; 2 mốc quét: khoảng T-3h và T-2h): kèo nhiều nhà cái, chấp, tài/xỉu, Edge đa thị trường, tín hiệu biến động, bẫy odds R5.
- **GĐ3** (mỗi 15 phút, trận cách giờ đá 15 đến 110 phút): đội hình chính thức, Tầng 1/2, vé xiên Tầng 3/4 (bảng riêng), phanh vốn, chốt FINAL_LOCKED khoảng T-30 phút.
- **GĐ4a** (Worker, mỗi 15 phút): tỷ số thật, kết quả 1X2, tất toán Tầng 1/2 để phanh vốn trong ngày.
- **GĐ4b** (05:30 GMT+7 = 22:30 UTC mỗi ngày, trước GĐ1 lúc 06:00): xG thật, nhật ký phút thi đấu, tất toán xiên, nguyên nhân thua, CLV, vạch đỏ hiệu chỉnh, và cộng kết quả trận vừa xong vào lịch sử đối đầu của cặp CLB.
**Chưa có:** xG thật cho GĐ1 (nên Tầng 1 chưa mở được, xem «Giới hạn thật»), phút cầu thủ đội tuyển, WPF thời tiết, TSS đối đầu phong cách, CCRI thẻ, lỗi phòng ngự, công thức 6 (động lực), C2/C3. Chưa chạy với khóa thật nào.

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
1. Mở `https://…workers.dev/api/health`. Mong đợi: `{"ok":true,"today_utc":"…","has_supabase":true}`.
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

## Bước 7. Bật GĐ2, GĐ3 và GĐ4b
1. **Cập nhật file vận hành:** ZIP không ghi đè được thư mục `.github`, nên mở repo → `.github/workflows/van-hanh.yml` → bấm bút chì → dán toàn bộ nội dung file `van-hanh.yml` mới → Commit. (File mới có thêm việc `chay-gd2-gd3` và `chay-gd4b`; GĐ1 đổi sang 06:00 GMT+7 cho khớp đặc tả 15.2.)
2. Tải `sop-master-app.zip` mới lên repo (ghi đè file cũ) → Actions → chạy `giai-nen-zip`.
3. Actions → chạy `nap-co-so-du-lieu` lại. Chạy lại an toàn; nhật ký cuối vẫn phải in `clubs 166`. Có thêm `20261201000900_h2h_pairs.sql` (bảng lịch sử đối đầu theo cặp CLB). Hai file trước đó: `20261201000600_tracking_view.sql` (cột GĐ2) và `20261201000700_g3_g4b_support.sql` (thêm 3 cột vào `player_minutes_log`, thêm cột GĐ3/GĐ4b vào view, thêm view `v_public_parlays` cho bảng xiên).
4. Cần secret `API_FOOTBALL_KEY` trong GitHub Actions (đã có ở Bước 6.4). Kèo, đội hình và xG thật chỉ lấy được từ API-Football (football-data.org không có).
5. Thử tay: Actions → Run workflow → `chay-gd2-gd3` rồi `chay-gd4b`. Mong đợi: xanh; nhật ký in số `considered`/`tracked`/`written`. Bằng 0 là bình thường nếu lúc đó không có trận nào đến hạn.
6. Kiểm tra bằng SQL: `select match_id, execution_status, tier1_line_odds_stakes, tier2_line_odds_stakes, risk_level_label from lockin_executions;`, `select * from parlay_tickets;`, `select match_id, xg_home_actual, net_pnl_coin, root_cause_category from closed_loop_audits;`, `select * from bankroll_daily;`.

### Cách mỗi giai đoạn chạy
- **Quota API-Football (Free ≈ 100 lượt/ngày):** kèo lấy theo lô (1 lượt cho cả giải trong một ngày), đội hình và thống kê lấy theo lô tối đa 20 trận mỗi lượt (`fixtures?ids=`). App chừa 10 lượt cho GĐ1/GĐ4a, hết mức thì dừng và ghi lý do, không gọi bừa. Mức ngày đổi bằng biến `API_FOOTBALL_DAILY_LIMIT`.
- **GĐ2:** mốc G2A khi còn 136–195 phút, G2B khi còn 81–135 phút (lưu `odds_snapshots.stage` = `T3H`, `T2H`). Trận nào xong mốc thì không quét lại; lỗi thì thử lại sau 15 phút.
- **GĐ3:** G3A khi còn 46–110 phút: nếu chưa có đội hình thì ghi E-02 (không có dự đoán cược) và thử lại mỗi 15 phút; có đội hình thì tính Edge và ra Tầng 1/2 tạm (`T1H_LINEUP_VERIFIED`). G3B khi còn 16–45 phút: chốt `FINAL_LOCKED`, lưu `lock_snapshot`. **Dòng đã chốt không bao giờ bị ghi đè.** Vé xiên khóa ngay khi đủ mọi chân có đội hình, cách giờ đá chân đầu hơn 5 phút.
- **GĐ4b:** chạy cho trận đã có 4a và cách giờ đá hơn 150 phút. Chưa có xG thật thì ghi PnL trước, thử lại; sau 30 giờ vẫn không có thì chốt với nhãn «xG thật không có từ nguồn».

### Những quy ước mình tự chọn (đặc tả chưa định nghĩa số, cần bạn duyệt)
- **Smart Money** chỉ dựa vào dịch chuyển kèo giữa hai mốc (chấp dịch ≥ 0,25 hoặc xác suất nhà đổi ≥ 2 điểm %), **không phải tiền thông minh thật**. Tầng 2 chỉ loại ứng viên đi ngược hướng dịch chuyển đó.
- **R5 bẫy odds** (`[BAY ODDS NHA CAI]`, E-04): chấp giảm ≥ 0,25 và giá cửa trên tăng ≥ 0,05. Đặc tả nói cửa sổ 30 phút; hai mốc GĐ2 cách nhau khoảng 1 giờ nên là xấp xỉ, và chưa kiểm được điều kiện «không đổi lực lượng».
- **Edge** = 0,3 × (xác suất Poisson − xác suất thị trường đã bỏ biên), tính cho 1X2, Chấp và Tài/Xỉu ở dòng chính; chọn cửa Edge cao nhất. Tầng 1: Edge ≥ 3%. Tầng 2: Edge ≥ 2% và khác thị trường với Tầng 1. Chân xiên: xác suất cuối ≥ 0,72 và Edge ≥ 3%.
- **Phanh vốn mức 3**: đặc tả nói «dừng, báo cáo nhanh, rồi cược lại ở mức 2». Vì hệ thống tự chạy không có người bấm «tiếp tục», mức 3 được xử lý là **mức 2 kèm nhãn E-12**. Mức 4 dừng hẳn đến hết ngày.
- **Trần vốn ngày (E-05)** xét theo thứ tự thời gian chốt từng trận, không sắp được theo Edge toàn ngày vì các trận chốt ở giờ khác nhau.
- **Xiên:** mỗi trận nằm tối đa trong 1 vé của mỗi tầng; Tầng 3 vốn 15, Tầng 4 (4–6 chân, payout ≥ 3,5) vốn 5. Lãi/lỗ vé chia đều cho các trận trong vé. Các dạng Tầng 4 đặc biệt khác (tỷ số chính xác, cầu thủ ghi bàn, thẻ) **chưa có** vì không có dữ liệu kèo.
- **D6 đổi HLV:** nếu một đội thay HLV mà chưa đá đủ 3 trận (đếm trong các trận đã lưu, không có trận cúp ngoài phạm vi) thì kéo xác suất mô hình về phía thị trường 10% và gắn E-10.
- **xg_variance** = (xG thật hai đội) − (xG nền hai đội). **RCII** dùng bàn thắng thay xG sau thẻ đỏ: (90 − phút)/90 × max(0, hiệu số bàn thua của đội bị thẻ sau thẻ); L-01 khi ≥ 0,15. L-04 khi đội ủng hộ có LFI > 0,75 hoặc dẫn trước rồi không thắng. L-03 (lỗi con người) không tự gán. **CLV** so với kèo chốt T-30 phút, không phải kèo đóng cửa thật.

### LFI, RQI, trục dọc: sẽ trống một thời gian
Cả ba tính từ **nhật ký phút thi đấu** (`player_minutes_log`), mà nhật ký chỉ bắt đầu được ghi từ lần GĐ4b đầu tiên chạy. Cần ít nhất 3 trận đã ghi của mỗi đội (và 2 trận trong 14 ngày cho LFI) thì mới tính; chưa đủ thì ghi `null` và nhãn thiếu dữ liệu, **không điền thay**. LFI luôn kèm nhãn `[LFI THIEU PHUT DOI TUYEN]` vì chưa có phút đội tuyển. Vai trò (CB, FB, CM, W, ST) suy ra từ ô lưới sơ đồ nên chỉ là suy đoán.

## Kiểm thử trên máy tính (tùy chọn)
Cài Node 22+, trong thư mục `app/` chạy `npm test`. Mong đợi: **77 tests pass**.

## Giới hạn thật của gói này
- **Chưa chạy với bất kỳ khóa hay máy chủ thật nào** (máy mình không có mạng). 44 test dùng dữ liệu giả lập và đúng dạng JSON mà mình biết từ tài liệu của hai nguồn; dạng thật có thể lệch, nếu lệch bạn gửi nhật ký lỗi.
- **Xác suất GĐ1 là Poisson theo bàn thắng 10 đến 15 trận gần nhất** (có hiệu chỉnh đối thủ, trọng số 50/30/20), gắn `xg_source = goals_based`. Không phải xG thật. Theo quy tắc đã duyệt, trận loại này **không dùng Tầng 1**. Hệ quả: **chừng nào GĐ1 chưa có nguồn xG thật thì Tầng 1 luôn trống**, mọi tín hiệu đi vào Tầng 2 (và xiên).
- **Giải cúp (C1)** chưa có xác suất vì thiếu Elo/xG để so sánh khác giải: trận vẫn được liệt kê, ghi `[THIEU DU LIEU - CAN BO SUNG THU CONG]`.
- **Giới hạn 10 ms CPU của Worker gói Free:** đo thô trên Node thấy một giải có thể tốn hơn mức đó, nên GĐ1 mặc định chạy ở GitHub Actions. Worker chỉ làm GĐ4a (nhẹ). Nếu GĐ4a báo lỗi vượt CPU trong nhật ký Worker, báo mình (cách xử lý: chia nhỏ hoặc nâng gói Workers trả phí).
- Ghép tên đội giữa nguồn dữ liệu và 166 CLB đã kiểm thử với khoảng 20 cách viết tên; tên lạ sẽ vào `team_aliases_pending` thay vì bị đoán.
- Football-data.org: bản Free chỉ phủ 5 giải VĐQG và C1; phải ghi nguồn «Football data provided by the Football-Data.org API» ở giao diện.
- `match_order` để trống ở GĐ1 (mỗi giải chạy một lượt riêng); giao diện xếp theo giờ đá.
- Giao diện chưa có đăng nhập, bảng xếp hạng, quảng cáo. 


## Giao diện GĐ1 / GĐ2 (bản mới)

- **GĐ1 – Kèo Hôm Nay:** mỗi trận một thẻ gồm giải đấu, giờ đá `dd/MM - HH:mm` theo múi giờ người dùng chọn (mặc định theo thiết bị), kèo 1X2 châu Âu, cược chấp, tài/xỉu và 3 nút Xem H2H / xG Base / Poisson. Trận xếp theo giờ đá tăng dần. Bấm ngôi sao: trận nhảy lên đầu danh sách (lưu trong trình duyệt), bấm lại để bỏ ghim.
- **GĐ2 – Tracking:** cùng bố cục GĐ1, nhưng các ô kèo (1X2, chấp, tài/xỉu) là **kèo hiện tại** do GĐ2 quét, có dòng "Cập nhật HH:mm". Ba nút cuối là **EV**, **Smart Money**, **Bẫy odds** (bấm để xem giải thích). Trang tự tải lại mỗi 60 giây; dữ liệu mới theo nhịp quét của GĐ2 (15 phút một lần trên GitHub Actions, hai mốc T-3h và T-2h trước giờ đá).
- **GĐ3 – Lockin:** mỗi trận một thẻ chỉ có trạng thái (CHỜ ĐỘI HÌNH, CÓ ĐỘI HÌNH, ĐÃ CHỐT, PHANH TRẬN) và các nút: **Đội hình** (sân bóng hai đội, đội nhà trên, đội khách dưới), **Top 3**, **Tầng 1**, **Tầng 2**. Dự đoán chỉ hiện khi bấm nút. Cuối trang có **Bảng xiên** với hai nút **Tầng 3** và **Tầng 4**, bấm mới xem phiếu. Các chỉ số thuật toán (LFI, RQI, trục dọc, cảnh báo đá trái sở trường, ghi chú chiến thuật) **không hiện trên giao diện và không có trong view công khai lẫn API**.
- **Gắn quảng cáo sau này:** trước khi mở Top 3, Tầng 1/2/3/4, trang gọi `window.SopHooks.beforeReveal(kind, id, tiepTuc)` nếu hàm này tồn tại; quảng cáo chỉ cần gọi `tiepTuc()` khi cho xem. Chưa có hàm thì mở ngay.
- **Code GĐ3 nằm riêng:** `public/gd3.js` (giao diện), `public/gd3.css` (kiểu dáng), `test/gd3.test.ts` (kiểm thử). Sửa GĐ3 chỉ cần mở ba file này, không phải đọc `lib.js`.
- **GĐ4 – Kiểm toán:** đầu trang có 3 ô tổng kết trong ngày (số trận đã kiểm toán, lãi/lỗ ròng, số trận có lãi). Mỗi thẻ có trạng thái (CHƯA CÓ KẾT QUẢ, ĐANG KIỂM TOÁN, ĐÃ KIỂM TOÁN), tỷ số cuối, lãi/lỗ ròng và hai nút **Kết quả** (tỷ số, xG thực tế) và **Lãi / lỗ** (từng tầng, chỉ xem khi bấm; đi qua `SopHooks.beforeReveal` như GĐ3). xG chính thức chưa có thì ghi rõ sẽ cập nhật sáng hôm sau. Các chỉ số nội bộ (CLV, RCII, mã lỗi gốc, biến thiên xG, hành động hiệu chỉnh mô hình) **không có trong view công khai lẫn API**; dữ liệu vẫn nằm trong cơ sở dữ liệu. Code GĐ4 nằm riêng: `public/gd4.js`, `public/gd4.css`, `test/gd4.test.ts`.
- EV hiển thị là *edge* = xác suất mô hình trừ xác suất thị trường (điểm %). Smart Money hiện chỉ dựa trên dịch chuyển kèo giữa hai mốc, chưa có dữ liệu khối lượng cược.
- **Ngôn ngữ và múi giờ:** hai ô chọn ở đầu trang (6 ngôn ngữ: EN, FR, ES, DE, IT, VI; múi giờ mặc định "Theo thiết bị"). Lựa chọn được nhớ trong trình duyệt. Múi giờ chỉ đổi **giờ hiển thị**; danh sách trận không phụ thuộc múi giờ. Vẫn dùng được `?lang=en` (hoặc fr, es, de, it, vi).
- **Cửa sổ vận hành (không còn nút chọn ngày):** Match_ID theo ngày UTC. GĐ1 chỉ quét các trận từ **16:30 hôm nay đến 04:00 sáng hôm sau giờ Việt Nam** (= 09:30Z đến 21:00Z cùng một ngày UTC, nên ngày của cửa sổ trùng ngày trong Match_ID). Trước 04:00 sáng vẫn là cửa sổ của ngày hôm trước. Trang GĐ1/GĐ2 chỉ hiện trận nằm trong cửa sổ hiện tại và chưa đá: trận rạng sáng đã đá tự ẩn, trận rạng sáng hôm sau tự hiện khi cửa sổ đổi lúc 04:00. GĐ3/GĐ4 giữ cả ngày trước để xem lại phiếu và kiểm toán. API: `/api/matches?date=YYYYMMDD` (ngày UTC, mặc định là ngày của cửa sổ hiện tại); tham số `day=` cũ đã bỏ. Trận đá ngoài cửa sổ (04:00 đến 16:30 giờ Việt Nam) không được quét.
- **Lịch sử đối đầu (H2H):** bảng `h2h_pairs`, mỗi cặp CLB một dòng, tối đa 5 trận gần nhất, mới nhất trước. Lần đầu gặp một cặp, GĐ1 lấy 5 trận từ SportAPI rồi lưu (`source = api+results`); từ đó GĐ1 chỉ đọc CSDL, không gọi nguồn. Khi một trận kết thúc, GĐ4b thêm kết quả mới vào cặp đó. Mỗi trận trong lịch sử ghi rõ đội nhà và đội khách của chính trận đó, nên cùng một cặp đảo sân vẫn hiện đúng ai đá sân nhà. Cặp chưa gặp nhau bao giờ thì để trống, không điền thay.

### Kèo mở cửa của GĐ1
`scripts/run-baseline.ts` lấy kèo từ API-Football khi có `API_FOOTBALL_KEY`: ưu tiên Saba, thiếu thì bù từ nhà cái khác (tên nhà cái ghi ở cột `odds_bookmaker_opening`). 1X2 lưu giá thập phân châu Âu; chấp và tài/xỉu lưu kiểu Hồng Kông (thập phân trừ 1, ví dụ 0.98). Thiếu kèo thì để trống, thẻ hiện dấu gạch. Mỗi lượt chạy tốn vài lượt API (theo giải và ngày); gói miễn phí 100 lượt/ngày.

### Chưa có dữ liệu
Kèo từ ESPN hiện không có cho các giải châu Âu (kiểm ngày 13/12: 0 trận có kèo), nên GĐ2 chưa theo dõi được trận nào và kèo mở cửa GĐ1 để trống. Cần thêm một cổng kèo (BongdaInfo đã đọc được 414 dòng kèo, chưa có bộ đọc).

## GD4a (ban gop) — ghi chu

Gop hai ban GD4a lam o hai thoi diem khac nhau thanh mot. Nguyen tac: lay du phan cua ca hai, khi trung viec thi giu ban dung hon.

- **Ti so + tat toan**: `results.ts` — nguon theo mua (football-data) + nguon theo ngay (LiveScore, SportAPI) cho C2/C3; canh bao E-16 khi qua 48 gio chua co ti so; E-16 chan GD1 khi co tran da xong ma chua audit (`priorAudit.ts`).
- **Hiep phu / luan luu**: ti so tat toan luon la 90 phut (null neu nguon khong co, khong doan). Ti so cuoi luu o `decided_in`, `et_goals_*`, `pen_goals_*` de biet doi di tiep (`advance.ts`; cup co ham SQL `refresh_cup_bracket`).
- **Phut thi dau**: `minutes.ts` dung chung cho 4a (ghi ngay sau FT, thu lai sau 60 phut neu thieu) va 4b (ghi de cung khoa). **The / goc / thay nguoi**: `stats4a.ts`. Hai buoc dung chung mot nguon `AuditSources` nen cung mot tran chi ton luot SportAPI mot lan.
- **BXH**: `standingsOf` (luat rieng tung giai) quyet dinh thu tu hang; `computeTable` tinh so lieu; cup dung `cup_league_phase`. **Live Standings Trigger** (he so dong luc, Cong thuc 6) ghi vao `live_standings_triggers` cho cac tran con lai cua vong, bo qua tran da FINAL_LOCKED.
- **SQL can chay theo thu tu**: `...1100` (bang trigger + cot hiep phu) → `...1200` (suat chau Au, nhanh loai) → `...1300` (`refresh_knockout_ties`) → `...1400` (`refresh_cup_bracket`). Bang `euro_spots` co dong `verified = false`: doi chieu nguon UEFA roi UPDATE.
- API-Football van **da bo**; `test/legacySource.ts` chi la nguon gia lap cho test.
