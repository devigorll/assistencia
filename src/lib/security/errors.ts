// Mensagens de erro seguras para o usuário. As mensagens de regra de negócio do banco (em português, escritas por nós)
// passam como estão; mensagens técnicas (Postgres/PostgREST/rede) são trocadas por textos genéricos e o detalhe vai só
// para o console do navegador, para diagnóstico. Nunca registre senhas, tokens ou chaves aqui.

const GENERIC = "Não foi possível concluir a operação. Tente novamente.";

const TECHNICAL =
  /(violates|row-level security|permission denied|duplicate key|constraint|relation "|column "|function (public|auth)\.|syntax error|jwt|pgrst|schema cache|could not|timeout|timed out|fetch failed|failed to fetch|network|econn|enotfound|\bsql\b|stack|undefined|\bnull value\b|invalid input|does not exist|already exists|\bat\s+\S+\.(ts|js|tsx):\d+)/i;

function messageOf(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return "";
}

export function friendlyError(err: unknown, fallback: string = GENERIC): string {
  const raw = messageOf(err).trim();
  if (!raw) return fallback;
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code ?? "") : "";

  if (/row-level security|permission denied/i.test(raw) || code === "42501") return "Você não tem permissão para realizar esta ação.";
  if (/duplicate key|already exists/i.test(raw) || code === "23505") return "Já existe um registro com estes dados.";
  if (/failed to fetch|fetch failed|network|econn|enotfound|timed out|timeout/i.test(raw)) return "Falha de conexão. Verifique sua internet e tente novamente.";
  if (/jwt|not authenticated|invalid claim/i.test(raw)) return "Sua sessão expirou. Entre novamente.";

  if (TECHNICAL.test(raw) || raw.length > 300 || /^[A-Z0-9_]{3,}$/.test(raw)) {
    if (typeof console !== "undefined") console.error("[erro técnico]", raw.slice(0, 500));
    return fallback;
  }
  return raw; // regra de negócio já escrita para o usuário
}

/** Mensagens do login: iguais para "e-mail inexistente", "senha errada" e "e-mail não confirmado" (evita descobrir quais e-mails existem). */
export function loginError(message: string): string {
  if (/rate limit|too many|over_request_rate_limit|429/i.test(message)) return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
  if (/failed to fetch|network|fetch failed/i.test(message)) return "Falha de conexão. Verifique sua internet e tente novamente.";
  return "E-mail ou senha inválidos.";
}
