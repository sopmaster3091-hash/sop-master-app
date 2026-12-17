// Doc bien moi truong DC_RHO (Dixon-Coles) va ap dung cho ca tien trinh. De trong / khong dat = giu mac dinh cua engine.
import { DC_RHO, setDcRho } from "../../engine/index.ts";

/** Tra ve rho dang dung. Gia tri sai (khong phai so, ngoai khoang cho phep) -> throw: thoat som con hon chay voi rho la. */
export function applyDcRho(env: Record<string, string | undefined>): number {
  const raw = (env.DC_RHO ?? "").trim();
  if (raw !== "") setDcRho(Number(raw.replace(",", ".")));
  return DC_RHO;
}
