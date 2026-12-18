// Ma cau thu trung tinh giua cac nguon: ho + so ao (khong dung id rieng cua tung nguon, khong dung ben san nha/khach).
// LiveScore (doi hinh GD3) va SportAPI (phut thi dau GD4b) dat ten khac nhau ("Pedro Neto" / "P. Neto") nhung cung ho va so ao,
// nen nhat ky phut thi dau ghi o GD4b van khop voi doi hinh o GD3 (nuoi chi so met moi LFI).
export function canonPlayerId(name: string, shirt: number | string | null | undefined): string {
  const parts = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/).filter((p) => p && !/^(jr|sr|junior|ii|iii)$/.test(p));
  const s = shirt === null || shirt === undefined || shirt === "" ? "x" : String(shirt);
  return `${parts[parts.length - 1] ?? ""}:${s}`;
}
