/** Cookies de sessão: SameSite=Lax (barra envio em requisições entre sites) e Secure em produção (só HTTPS). */
export const authCookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};
