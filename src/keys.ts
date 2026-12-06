// Supabase co hai kieu khoa: JWT cu (anon, service_role) va khoa moi (sb_publishable_..., sb_secret_...).
// Khoa moi KHONG phai JWT nen khong duoc gui trong header Authorization; chi gui header apikey.
export function supabaseAuthHeaders(key: string): Record<string, string> {
  return key.startsWith("sb_") ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };
}
