// Moi giai co CLB trong 166 CLB tham gia ma can lay phut thi dau (dung chung cho nap-fotmob va co-tran). Ma giai FotMob.
import { FOTMOB_LEAGUES } from "./xgMatches.ts";

export const MINUTE_CUPS: Record<string, string> = { FAC: "132", EFLC: "133", CDR: "138", COPPA: "141", DFB: "209", CDF: "134",
  // Sieu cup: Anh, Tay Ban Nha, Y, Duc, Phap, chau Au.
  ENGSC: "247", ESPSC: "139", ITASC: "222", GERSC: "8924", FRASC: "207", UEFASC: "74",
  // FIFA Intercontinental Cup.
  FIFAIC: "10703" };
export const MINUTE_COMPS: Record<string, string> = { ...FOTMOB_LEAGUES, ...MINUTE_CUPS };
