// Verificações ESTÁTICAS das migrations da assistência (não substituem rodar supabase/tests/*.sql no banco real).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = (f) => readFileSync(new URL(f, dir), "utf8").replace(/\r\n/g, "\n");
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const all = files.map(sql).join("\n");
const noComments = all.replace(/--[^\n]*/g, "");

const NEW_TABLES = ["business_segments", "store_modules", "store_sequences", "customers", "devices", "service_orders", "service_order_items", "service_order_events", "service_order_payments", "service_catalog"];

test("migrations são incrementais e numeradas depois da 0015 da loja", () => {
  assert.deepEqual(files.map((f) => f.slice(0, 4)), ["0016", "0017", "0018", "0019"]);
});

test("NÃO prejudica a loja de roupas: nada é apagado e só 2 tabelas existentes recebem colunas novas", () => {
  assert.ok(!/\btruncate\b/i.test(noComments), "sem TRUNCATE");
  assert.ok(!/drop\s+column/i.test(noComments), "sem DROP COLUMN nas migrations");
  for (const m of noComments.matchAll(/drop\s+table\s+(?:if exists\s+)?([^;]+);/gi)) assert.fail(`DROP TABLE: ${m[1]}`);
  for (const m of noComments.matchAll(/delete\s+from\s+public\.(\w+)/gi)) assert.ok(["service_order_items"].includes(m[1]), `DELETE em ${m[1]}`);
  const alters = new Set([...noComments.matchAll(/alter\s+table\s+(?:if exists\s+)?public\.(\w+)/gi)].map((m) => m[1]));
  const allowed = new Set([...NEW_TABLES, "stores", "stock_movements"]);
  for (const t of alters) assert.ok(allowed.has(t), `ALTER TABLE em tabela da loja: ${t}`);
  assert.match(noComments, /alter table public\.stores add column if not exists segment text not null default 'apparel'/i, "lojas existentes viram 'apparel'");
  // Único DML em tabela da loja: baixa/devolução de ESTOQUE das peças (integração intencional com o estoque compartilhado)
  for (const m of noComments.matchAll(/\b(update|insert into)\s+public\.(products|orders|sales|financial_transactions|product_variants|order_items|payment_methods|categories)\b([^;]*)/gi)) {
    const ok = /^update$/i.test(m[1]) && m[2] === "product_variants" && /^\s*set stock = stock [+-] r\.quantity/i.test(m[3]);
    assert.ok(ok, `DML inesperado em ${m[2]}: ${m[0].slice(0, 80)}`);
  }
  assert.ok(!/create or replace function public\.(create_order|confirm_sale|admin_save_product|list_sales|dashboard_summary|cash_summary|revenue_history|register_sale_adjustment|cancel_order|update_order_items|admin_create_order|resolve_store|current_store_id|is_staff|is_admin)\b/i.test(noComments), "funções da loja intocadas");
});

test("tabelas novas: RLS ligado e visitante sem acesso (exceto leitura do catálogo de serviços)", () => {
  for (const t of NEW_TABLES) assert.match(all, new RegExp(`alter table public\\.${t}\\s+enable row level security`), t);
  const anonGrants = [...noComments.matchAll(/grant ([^;]+?) to ([^;]*\banon\b[^;]*);/gi)].filter((m) => !/execute/i.test(m[1]));
  assert.equal(anonGrants.length, 1);
  assert.match(anonGrants[0][1], /select on public\.service_catalog/i);
  assert.ok(!/grant[^;]*\b(insert|update|delete|all)\b[^;]*to[^;]*anon/i.test(noComments.replace(/revoke[^;]*;/gi, "")));
});

test("políticas RLS próprias da assistência (prefixo repair_) exigem o módulo habilitado", () => {
  const policies = [...noComments.matchAll(/create policy (\w+) on public\.(\w+)/gi)];
  for (const [, name, table] of policies) {
    if (table === "store_modules") continue;
    assert.ok(name.startsWith("repair_"), `política fora do padrão: ${name}`);
  }
  const body = all.slice(all.indexOf("-- 10) RLS")).replace(/--[^\n]*/g, "");
  assert.ok((body.match(/store_has_module/g) ?? []).length >= 6);
  const writes = [...noComments.matchAll(/create policy (\w+) on public\.(\w+) for (all|insert|update|delete)/gi)].map((m) => m[2]);
  assert.deepEqual([...new Set(writes)], ["service_catalog"]);
  assert.match(all, /repair_manager_write_service_catalog[\s\S]{0,900}in \('admin', 'manager'\)/);
  assert.match(all, /repair_staff_read_service_order_payments[\s\S]{0,600}in \('admin', 'manager', 'staff'\)/, "técnico não lê pagamentos");
});

test("funções: SECURITY DEFINER com search_path, revoke explícito, e só 5 liberadas a visitantes", () => {
  const defs = [...noComments.matchAll(/create or replace function public\.(\w+)\s*\(([\s\S]*?)\)\s*(returns[\s\S]*?)\bas \$/gi)];
  assert.ok(defs.length >= 24, `funções encontradas: ${defs.length}`);
  for (const [, name, , head] of defs) {
    if (/security definer/i.test(head)) {
      assert.match(head, /set search_path/i, name);
      assert.ok(new RegExp(`revoke all on function public\\.${name}\\b`, "i").test(noComments), `${name} sem revoke`);
    }
  }
  const anonExec = [...noComments.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([^;]*)/gi)].filter((m) => /\banon\b/.test(m[2])).map((m) => m[1]).sort();
  assert.deepEqual(anonExec, ["create_service_request", "get_store_segment", "respond_service_budget", "store_has_module", "track_service_order"]);
});

test("acompanhamento público não vaza dados pessoais nem custos", () => {
  const fn = all.slice(all.indexOf("function public.track_service_order"), all.indexOf("revoke all on function public.track_service_order"));
  for (const secret of ["phone", "email", "document", "imei", "unit_cost", "notes", "diagnosis", "technician"]) assert.ok(!new RegExp(`\\b${secret}\\b`, "i").test(fn), `track_service_order expõe ${secret}`);
  assert.match(fn, /rl_allow\('trk:ip:'/);
  assert.ok(!/\bstable\b/i.test(fn.slice(0, 200)), "não pode ser STABLE (grava o contador de abuso)");
});

test("solicitação pública: limite por loja e origem, sem alterar cliente existente, token aleatório", () => {
  const fn = all.slice(all.indexOf("function public.create_service_request"), all.indexOf("revoke all on function public.create_service_request"));
  assert.match(fn, /rl_allow\('svc:store:'/); assert.match(fn, /rl_allow\('svc:ip:'/);
  assert.ok(!/update public\.customers/i.test(fn), "visitante não edita cadastro existente");
  assert.match(fn, /get_store_segment\(p_store_id\) is distinct from 'phone_repair'/, "só empresas do segmento assistência");
  assert.match(all, /tracking_token\s+uuid not null default gen_random_uuid\(\) unique/);
});

test("operações sensíveis: estorno exige papel + código; entrega exige pagamento; cancelar exige motivo", () => {
  const refund = all.slice(all.indexOf("function public.repair_refund_payment"), all.indexOf("revoke all on function public.repair_refund_payment"));
  assert.match(refund, /in \('admin', 'manager'\)/); assert.match(refund, /check_store_pin/);
  const tr = all.slice(all.indexOf("function public.repair_transition_service_order"), all.indexOf("revoke all on function public.repair_transition_service_order"));
  assert.match(tr, /paid_amount < so\.total/); assert.match(tr, /Informe o motivo do cancelamento/); assert.match(tr, /for update/i);
  assert.match(tr, /v_stock < r\.quantity/, "baixa de estoque bloqueia estoque insuficiente");
});

test("demonstração: empresa separada e marcada; remoção só apaga empresa de demonstração", () => {
  const demo = read("supabase/demo/001_repair_demo.sql");
  assert.match(demo, /platform_create_repair_store\([^;]*,\s*true\)/, "cria com p_demo = true");
  assert.match(demo, /v_loja_ja_tem_store_slug boolean := false/, "PASSO 0 exige confirmação explícita");
  assert.match(demo, /já pertence a outra empresa/, "não move a conta do dono da loja para a demonstração");
  assert.ok(!/\b(update|delete from)\s+public\.(products|orders|sales|product_variants|customers)\b[^;]*where[^;]*store_id\s*<>/i.test(demo));
  const rm = read("supabase/demo/002_remove_repair_demo.sql");
  assert.match(rm, /where slug = v_slug and is_demo/);
  assert.match(rm, /NÃO está marcada como demonstração/);
  const rb = read("supabase/rollback/0016_0019_rollback.sql");
  assert.match(rb, /DESTRUTIVO/); assert.ok(!/drop table[^;]*\b(products|orders|sales|product_variants)\b/i.test(rb));
});
