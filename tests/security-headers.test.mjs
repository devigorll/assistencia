import test from "node:test";
import assert from "node:assert/strict";
import { buildCsp, buildSecurityHeaders, buildHeaderRules } from "../config/security-headers.mjs";

const SB = "https://abcd.supabase.co";

test("CSP de produção: restritiva e limitada ao próprio site + Supabase", () => {
  const csp = buildCsp({ supabaseUrl: SB, isProd: true });
  for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "upgrade-insecure-requests"]) assert.ok(csp.includes(d), d);
  assert.ok(csp.includes(`connect-src 'self' ${SB} wss://abcd.supabase.co`));
  assert.ok(csp.includes(`img-src 'self' data: blob: ${SB}`));
  assert.ok(!csp.includes("'unsafe-eval'"), "eval não pode estar liberado em produção");
  assert.ok(!/\*/.test(csp), "sem curinga");
  assert.ok(!/http:\/\//.test(csp), "sem origens http");
});

test("CSP de desenvolvimento libera eval só fora de produção", () => {
  assert.ok(buildCsp({ supabaseUrl: SB, isProd: false }).includes("'unsafe-eval'"));
  assert.ok(!buildCsp({ supabaseUrl: SB, isProd: false }).includes("upgrade-insecure-requests"));
});

test("sem URL do Supabase a CSP continua válida e fechada", () => {
  const csp = buildCsp({ isProd: true });
  assert.ok(csp.includes("connect-src 'self'") && !csp.includes("undefined"));
  assert.doesNotThrow(() => buildCsp({ supabaseUrl: "isto não é url", isProd: true }));
});

test("cabeçalhos essenciais presentes", () => {
  const h = Object.fromEntries(buildSecurityHeaders({ supabaseUrl: SB, isProd: true }).map((x) => [x.key, x.value]));
  assert.equal(h["X-Content-Type-Options"], "nosniff");
  assert.equal(h["X-Frame-Options"], "DENY");
  assert.equal(h["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(h["Strict-Transport-Security"], /max-age=31536000/);
  assert.match(h["Permissions-Policy"], /camera=\(\)/);
  assert.equal(h["Cross-Origin-Opener-Policy"], "same-origin");
  assert.ok(h["Content-Security-Policy"]);
});

test("HSTS só em produção; modo só-relatório troca o nome do cabeçalho", () => {
  assert.ok(!buildSecurityHeaders({ isProd: false }).some((x) => x.key === "Strict-Transport-Security"));
  const ro = buildSecurityHeaders({ supabaseUrl: SB, isProd: true, reportOnly: true }).map((x) => x.key);
  assert.ok(ro.includes("Content-Security-Policy-Report-Only") && !ro.includes("Content-Security-Policy"));
});

test("painel admin: sem cache e fora dos buscadores", () => {
  const rules = buildHeaderRules({ supabaseUrl: SB, isProd: true });
  const admin = rules.find((r) => r.source === "/admin/:path*");
  assert.ok(admin);
  const h = Object.fromEntries(admin.headers.map((x) => [x.key, x.value]));
  assert.match(h["Cache-Control"], /no-store/);
  assert.match(h["X-Robots-Tag"], /noindex/);
  assert.ok(rules.some((r) => r.source === "/:path*"));
});
