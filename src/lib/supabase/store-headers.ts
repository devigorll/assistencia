/**
 * Cabeçalhos que dizem ao banco QUAL empresa este aplicativo está usando (migration 0020).
 * O banco só aceita a escolha se o usuário logado tiver vínculo ativo nessa empresa (store_members):
 * o cabeçalho escolhe entre as empresas do próprio usuário, não concede acesso a nenhuma outra.
 */
export function storeHeaders(slug: string | null | undefined, host: string | null | undefined): Record<string, string> {
  const h: Record<string, string> = {};
  const s = (slug ?? "").trim().toLowerCase();
  const hs = (host ?? "").split(":")[0].trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9-]{0,79}$/.test(s)) h["x-store-slug"] = s;
  if (/^[a-z0-9.-]{1,255}$/.test(hs)) h["x-store-host"] = hs;
  return h;
}
