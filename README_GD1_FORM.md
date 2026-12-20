# Patch GD1: bo sung "Phong do 5 tran gan nhat"

Giai nen DE LEN thu muc goc app (da ap patch Elo truoc: elo.ts, strength.ts, xg.ts). File trong zip nay thay:
- src/pipeline/form.ts      them sideFormOf() (T/H/B + ban thang/thua TB cua 5 tran moi nhat)
- src/pipeline/baseline.ts  ban Elo + ghi phong do vao match_side_markets sau upsertBaseline
- src/repo.ts               them upsertSideForm (tuy chon) -> bang match_side_markets
- test/gd1_form_side.test.ts

Khong can migration moi (cot form_* da co trong 20261201002000_side_markets.sql). Khong goi them nguon: dung du lieu LiveScore GD1 da tai.
Doi khong co du lieu -> khong ghi cot cua doi do (UI van hien "Chua co du lieu"). Loi ghi chi vao report.sideForm / providerFailures, khong lam hong GD1.
Sau khi deploy, chay lai workflow GD1 de dien cho cac tran hom nay.
