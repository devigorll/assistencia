// Verificação estática de segurança (roda antes do build e dá para rodar com `npm run security:check`).
// Barra regressões: segredos no código, HTML/JS dinâmico inseguro, escrita direta em tabelas protegidas,
// páginas do painel sem guarda de autorização, tabelas sem RLS e funções SECURITY DEFINER sem search_path/revoke.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const failures = [];
const fail = (check, msg) => failures.push(`[${check}] ${msg}`);

function walk(dir, out = []) {
  if (!existsSync(dir)) return out; // pasta ausente = nada a verificar
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".next" || n === ".git") continue;
    const p = join(dir, n);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const src = walk(join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f));

// 1) Padrões proibidos no código-fonte
const FORBIDDEN = [
  [/service_role|SERVICE_ROLE|sb_secret/, "chave administrativa do Supabase referenciada no código"],
  [/dangerouslySetInnerHTML/, "dangerouslySetInnerHTML (risco de XSS)"],
  [/\beval\s*\(|new Function\s*\(|document\.write\s*\(/, "execução dinâmica de código"],
  [/\.innerHTML\s*=/, "atribuição a innerHTML (risco de XSS)"],
  [/\.nextLevel\b/, "MFA: nextLevel vem do cookie (editável pelo cliente); use user.factors de getUser()"],
  [/NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE|PRIVATE|PASSWORD|TOKEN)/, "variável NEXT_PUBLIC_ com nome de segredo (iria para o navegador)"],
];
for (const f of src) {
  const t = read(f);
  for (const [re, why] of FORBIDDEN) if (re.test(t)) fail("codigo", `${relative(root, f)}: ${why}`);
}

// 2) Escrita direta (insert/update/delete/upsert) só nas tabelas liberadas. O resto muda por funções do banco (RPC).
const DIRECT_WRITE_OK = new Set(["categories", "product_images", "store_settings", "service_catalog"]);
for (const f of src) {
  const t = read(f);
  for (const m of t.matchAll(/\.from\(\s*["'`](\w+)["'`]\s*\)\s*\.\s*(insert|update|delete|upsert)\b/g)) {
    if (!DIRECT_WRITE_OK.has(m[1])) fail("escrita-direta", `${relative(root, f)}: ${m[2]} direto em "${m[1]}" (use uma função RPC)`);
  }
}

// 3) Toda página do painel confere a autorização no servidor
for (const f of walk(join(root, "src/app/admin/(panel)")).filter((x) => x.endsWith("page.tsx"))) {
  if (!/requireStaff|requireAdmin|requireRole/.test(read(f))) fail("autorizacao", `${relative(root, f)}: página do painel sem requireStaff()/requireAdmin()`);
}
const routes = walk(join(root, "src/app")).filter((x) => x.endsWith("route.ts"));
for (const f of routes) if (!/getStaffStatus|requireStaff|requireAdmin|requireRole/.test(read(f)) && f.includes("admin")) fail("autorizacao", `${relative(root, f)}: rota do painel sem verificação de equipe`);

// 4) Banco: RLS, search_path e permissões das funções (lê as migrações)
const migDir = join(root, "supabase/migrations");
if (existsSync(migDir)) {
  const sql = readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort().map((f) => ({ f, t: read(join(migDir, f)) }));
  const all = sql.map((x) => x.t).join("\n");

  const tables = [...all.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)].map((m) => m[1]);
  for (const t of new Set(tables)) {
    const direct = new RegExp(`alter table (?:if exists )?public\\.${t}\\s+enable row level security`, "i").test(all);
    const viaLoop = sql.some((x) => /enable row level security/i.test(x.t) && new RegExp(`'${t}'`).test(x.t) && /execute format\(\s*'alter table public\.%I enable row level security/i.test(x.t));
    if (!direct && !viaLoop) fail("rls", `tabela public.${t} sem "enable row level security"`);
  }

  const dynamicRevoke = (all.match(/p\.proname in \(([^)]*)\)/gi) ?? []).join(" ");
  const fnRe = /create (?:or replace )?function public\.(\w+)\s*\(([\s\S]*?)\)\s*([\s\S]*?)\bas \$\$/gi;
  const seen = new Map();
  for (const m of all.matchAll(fnRe)) seen.set(m[1], m[3]); // vale a última definição
  for (const [name, head] of seen) {
    if (!/security definer/i.test(head)) continue;
    if (!/set search_path/i.test(head) && !new RegExp(`alter function[^;]*${name}[^;]*set search_path`, "i").test(all) && !new RegExp(`'${name}'`).test(all.match(/proname in \([^)]*\)[\s\S]{0,400}set search_path/i)?.[0] ?? ""))
      fail("sql-definer", `função ${name}: SECURITY DEFINER sem "set search_path"`);
    const isTrigger = /returns trigger/i.test(head);
    const revoked = new RegExp(`revoke[^;]*on function public\\.${name}\\b`, "i").test(all) || new RegExp(`'${name}'`).test(dynamicRevoke);
    if (!revoked && !isTrigger) fail("sql-definer", `função ${name}: SECURITY DEFINER sem revoke explícito de execução`);
  }
}

// 5) Cabeçalhos de segurança e .gitignore
try {
  const { buildCsp } = await import(pathToFileURL(join(root, "config/security-headers.mjs")).href);
  const csp = buildCsp({ supabaseUrl: "https://x.supabase.co", isProd: true });
  for (const need of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "default-src 'self'"])
    if (!csp.includes(need)) fail("headers", `CSP sem "${need}"`);
} catch (e) { fail("headers", `config/security-headers.mjs inválido: ${e.message}`); }
if (!existsSync(join(root, ".gitignore")) || !/^\.env/m.test(read(join(root, ".gitignore")))) fail("segredos", ".gitignore não protege o arquivo .env");

if (failures.length) {
  console.error(`\n✘ Verificação de segurança: ${failures.length} problema(s)\n` + failures.map((f) => "  - " + f).join("\n") + "\n");
  process.exit(1);
}
console.log("✔ Verificação de segurança estática passou.");
