// Validação de endereços vindos do banco ou do usuário antes de virarem link (evita "javascript:", "data:", etc.).

/** Só http(s), sem usuário/senha embutidos, até 500 caracteres. Qualquer outra coisa vira null. */
export function safeHttpUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  const s = u.trim();
  if (!s || s.length > 500) return null;
  try {
    const url = new URL(s);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Link do WhatsApp a partir de um telefone (só dígitos, 8 a 15). */
export function whatsappHref(n: unknown): string | null {
  if (typeof n !== "string" && typeof n !== "number") return null;
  const digits = String(n).replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}

/** Escapa os curingas do LIKE/ILIKE (\\, % e _) para a busca tratar o texto digitado literalmente. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
