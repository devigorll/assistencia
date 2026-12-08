// O verificador de segurança precisa PEGAR violações de verdade (testes negativos) e passar no projeto real.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const project = resolve(import.meta.dirname, "..");
const script = join(project, "scripts/security-check.mjs");
const run = (cwd) => spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });

function fixture(files) {
  const d = mkdtempSync(join(tmpdir(), "seccheck-"));
  mkdirSync(join(d, "config"), { recursive: true });
  copyFileSync(join(project, "config/security-headers.mjs"), join(d, "config/security-headers.mjs"));
  writeFileSync(join(d, ".gitignore"), ".env\n.env.local\n");
  for (const [p, t] of Object.entries(files)) { mkdirSync(join(d, p, ".."), { recursive: true }); writeFileSync(join(d, p), t); }
  return d;
}

test("projeto real passa", () => {
  const r = run(project);
  assert.equal(r.status, 0, r.stderr);
});

test("fixture limpa passa", () => {
  const d = fixture({
    "src/app/admin/(panel)/ok/page.tsx": 'import { requireStaff } from "x";\nexport default async function P(){ await requireStaff(); return null }',
    "supabase/migrations/0001.sql": "create table public.t (id int);\nalter table public.t enable row level security;\ncreate or replace function public.f() returns int language sql security definer set search_path = public as $$ select 1 $$;\nrevoke all on function public.f() from public;",
  });
  try { assert.equal(run(d).status, 0, run(d).stderr); } finally { rmSync(d, { recursive: true, force: true }); }
});

for (const [name, files, expect] of [
  ["service_role no código", { "src/a.ts": 'const k = process.env.SUPABASE_SERVICE_ROLE_KEY;' }, /chave administrativa/],
  ["dangerouslySetInnerHTML", { "src/a.tsx": "export const A = () => <div dangerouslySetInnerHTML={{ __html: x }} />;" }, /dangerouslySetInnerHTML/],
  ["eval", { "src/a.ts": "eval('1+1');" }, /execução dinâmica/],
  ["MFA confiando em nextLevel", { "src/a.ts": "if (aal.nextLevel === 'aal2') {}" }, /nextLevel vem do cookie/],
  ["segredo em NEXT_PUBLIC", { "src/a.ts": "const k = process.env.NEXT_PUBLIC_API_SECRET;" }, /NEXT_PUBLIC_/],
  ["escrita direta em tabela protegida", { "src/a.ts": 'await supabase.from("products").update({ price: 1 }).eq("id", 1);' }, /direto em "products"/],
  ["escrita direta multilinha", { "src/a.ts": 'await supabase\n  .from("product_variants")\n  .delete()\n  .eq("id", 1);' }, /direto em "product_variants"/],
  ["página do painel sem guarda", { "src/app/admin/(panel)/x/page.tsx": "export default async function P(){ return null }" }, /sem requireStaff/],
  ["tabela sem RLS", { "supabase/migrations/0001.sql": "create table public.segredos (id int);" }, /public\.segredos sem "enable row level security"/],
  ["SECURITY DEFINER sem search_path", { "supabase/migrations/0001.sql": "create or replace function public.g() returns int language sql security definer as $$ select 1 $$;\nrevoke all on function public.g() from public;" }, /sem "set search_path"/],
  ["SECURITY DEFINER sem revoke", { "supabase/migrations/0001.sql": "create or replace function public.h() returns int language sql security definer set search_path = public as $$ select 1 $$;" }, /sem revoke explícito/],
]) {
  test(`detecta: ${name}`, () => {
    const d = fixture(files);
    try {
      const r = run(d);
      assert.equal(r.status, 1, "deveria falhar");
      assert.match(r.stderr, expect);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
}
