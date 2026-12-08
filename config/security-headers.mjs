// Cabeçalhos HTTP de segurança (usados por next.config.ts). Arquivo sem dependências para poder ser testado com Node puro.
//
// CSP: política restritiva e compatível com o projeto (Next.js + next-themes + framer-motion exigem scripts/estilos "inline";
// por isso 'unsafe-inline'). O que ela garante: nada de frames de terceiros, nada de plugins, nada de formulários para fora,
// scripts/imagens/conexões só do próprio site e do seu projeto Supabase. Se algo legítimo for bloqueado, ligue
// CSP_REPORT_ONLY=true na Vercel (modo só-relatório) e me envie o aviso do console.

/** @param {{ supabaseUrl?: string, isProd?: boolean, reportOnly?: boolean }} opts */
export function buildCsp({ supabaseUrl, isProd = true } = {}) {
  let sb = null;
  let ws = null;
  try {
    if (supabaseUrl) { const u = new URL(supabaseUrl); sb = u.origin; ws = `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}`; }
  } catch { /* URL inválida: segue sem a origem do Supabase (o build mostrará o erro de ambiente) */ }

  /** @type {Record<string, string[]>} */
  const d = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(isProd ? [] : ["'unsafe-eval'"])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...(sb ? [sb] : [])],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...(sb ? [sb] : []), ...(ws ? [ws] : [])],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    ...(isProd ? { "upgrade-insecure-requests": [] } : {}),
  };
  return Object.entries(d).map(([k, v]) => (v.length ? `${k} ${v.join(" ")}` : k)).join("; ");
}

/** @param {{ supabaseUrl?: string, isProd?: boolean, reportOnly?: boolean }} opts */
export function buildSecurityHeaders(opts = {}) {
  const { isProd = true, reportOnly = false } = opts;
  const h = [
    { key: reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", value: buildCsp(opts) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" }, // legado; o frame-ancestors da CSP já cobre navegadores atuais
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ];
  if (isProd) h.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
  return h;
}

/** Regras para o next.config: tudo recebe os cabeçalhos; o painel também nunca é guardado em cache nem indexado. */
export function buildHeaderRules(opts = {}) {
  return [
    { source: "/:path*", headers: buildSecurityHeaders(opts) },
    {
      source: "/admin/:path*",
      headers: [
        { key: "Cache-Control", value: "no-store, max-age=0" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      ],
    },
  ];
}
