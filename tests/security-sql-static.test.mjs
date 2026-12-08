// Verificações ESTÁTICAS das migrations da assistência (não substituem rodar supabase/tests/*.sql no banco real).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = (f) => readFileSync(new URL(f, dir), "utf8").replace(/\r\n/g, "\n");
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
// 0016–0019: módulo da assistência (não pode tocar em funções/políticas da loja). 0020: vínculos multiempresa (testada à parte).
const repairFiles = files.filter((f) => f < "0020");   // 0020 e 0021 têm testes próprios abaixo
const all = repairFiles.map(sql).join("\n");
const noComments = all.replace(/--[^\n]*/g, "");

const NEW_TABLES = ["business_segments", "store_modules", "store_sequences", "customers", "devices", "service_orders", "service_order_items", "service_order_events", "service_order_payments", "service_catalog"];

test("migrations são incrementais e numeradas depois da 0015 da loja", () => {
  assert.deepEqual(files.map((f) => f.slice(0, 4)), ["0016", "0017", "0018", "0019", "0020", "0021", "0022"]);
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
  assert.match(demo, /já tem uma empresa principal/, "não muda a empresa principal do dono da loja para a demonstração");
  assert.ok(!/\b(update|delete from)\s+public\.(products|orders|sales|product_variants|customers)\b[^;]*where[^;]*store_id\s*<>/i.test(demo));
  const rm = read("supabase/demo/002_remove_repair_demo.sql");
  assert.match(rm, /where slug = v_slug and is_demo/);
  assert.match(rm, /NÃO está marcada como demonstração/);
  const rb = read("supabase/rollback/0016_0019_rollback.sql");
  assert.match(rb, /DESTRUTIVO/); assert.ok(!/drop table[^;]*\b(products|orders|sales|product_variants)\b/i.test(rb));
});

// ---------------------------------------------------------------------------------------------
// 0020 — um usuário em várias empresas
// ---------------------------------------------------------------------------------------------
const m20 = sql("0020_multi_store_members.sql");
const m20nc = m20.replace(/--[^\n]*/g, "");
const fnBody = (name) => m20nc.slice(m20nc.indexOf(`function public.${name}`), m20nc.indexOf("$$;", m20nc.indexOf(`function public.${name}`)));

test("0020: aditiva — nada da loja é apagado; vínculos criados a partir dos perfis existentes", () => {
  assert.ok(!/\btruncate\b|drop\s+table|drop\s+column|delete\s+from/i.test(m20nc), "sem remoção de dados");
  const alters = new Set([...m20nc.matchAll(/alter\s+table\s+(?:if exists\s+)?public\.(\w+)/gi)].map((m) => m[1]));
  assert.deepEqual([...alters], ["store_members"]);
  assert.match(m20nc, /insert into public\.store_members[\s\S]{0,200}from public\.profiles p[\s\S]{0,80}on conflict \(user_id, store_id\) do nothing/);
});

test("0020: vínculo só muda pelo SQL Editor; API só lê (própria linha ou equipe da empresa atual)", () => {
  assert.match(m20nc, /alter table public\.store_members enable row level security/);
  assert.match(m20nc, /revoke all on public\.store_members from anon, authenticated;\s*grant select on public\.store_members to authenticated;/);
  const writes = [...m20nc.matchAll(/create policy (\w+) on public\.store_members for (all|insert|update|delete)/gi)];
  assert.equal(writes.length, 0, "sem política de escrita");
  for (const f of ["platform_add_member", "platform_remove_member", "platform_set_primary_store", "platform_list_members", "platform_assign_user"]) {
    assert.match(fnBody(f), /if auth\.uid\(\) is not null then raise exception/, `${f} precisa recusar usuário logado`);
    assert.match(m20nc, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated`), `${f} sem revoke`);
  }
});

test("0020: o cabeçalho só escolhe entre empresas do próprio usuário (exige vínculo ativo, sem cair para outra)", () => {
  const cm = fnBody("current_membership");
  assert.match(cm, /m\.user_id = auth\.uid\(\) and m\.store_id = v_hint and m\.is_active and s\.is_active/);
  assert.match(cm, /if v_hint is null then[\s\S]*from public\.profiles p/, "sem cabeçalho = comportamento anterior");
  assert.match(fnBody("current_store_id"), /current_membership\(\)\)\.store_id/);
  assert.match(fnBody("is_admin"), /current_membership\(\)\)\.role = 'admin'/);
  for (const f of ["request_store_hint", "current_membership", "is_store_member", "sync_member_from_profile", "sync_profile_from_member"]) {
    assert.match(m20nc, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated`), `${f} deve ser interna`);
  }
  assert.match(m20nc, /grant execute on function public\.my_staff_context\(\) to authenticated/);
  assert.ok(!/grant[^;]*to[^;]*\banon\b/i.test(m20nc), "nada liberado a visitantes");
});

test("0020: definer com search_path; técnico da OS precisa ser membro ativo; sincronia sem recursão", () => {
  const defs = [...m20nc.matchAll(/create or replace function public\.(\w+)\s*\(([\s\S]*?)\)\s*(returns[\s\S]*?|language[\s\S]*?)\bas \$/gi)];
  assert.ok(defs.length >= 16, `funções: ${defs.length}`);
  for (const [, name, , head] of defs) if (/security definer/i.test(head)) assert.match(head, /set search_path/i, name);
  assert.equal((m20nc.match(/public\.is_store_member\(v_tech, v_store\)/g) ?? []).length, 2);
  assert.ok(!/from public\.profiles where id = v_tech/.test(m20nc));
  assert.equal((m20nc.match(/pg_trigger_depth\(\) > 1/g) ?? []).length, 2);
});

test("0020: rollback e teste no banco existem", () => {
  assert.match(read("supabase/rollback/0020_rollback.sql"), /drop table if exists public\.store_members/);
  const t = read("supabase/tests/multi_store_test.sql");
  for (const k of ["x-store-slug", "RESULTADO: TUDO OK", "E1 usuário da assistência entrou na loja pelo cabeçalho"]) assert.ok(t.includes(k), k);
});

// ---------------------------------------------------------------------------------------------
// 0021 — estoque interno × venda
// ---------------------------------------------------------------------------------------------
const m21 = sql("0021_stock_kinds.sql");
const m21nc = m21.replace(/--[^\n]*/g, "");

test("0021: aditiva — nada apagado; itens existentes viram 'sale'", () => {
  assert.ok(!/\btruncate\b|drop\s+table|drop\s+column|delete\s+from\s+public\.(?!service_order_items)/i.test(m21nc));
  assert.match(m21nc, /alter table public\.products\s+add column if not exists stock_kind text not null default 'sale'/);
  assert.match(m21nc, /alter table public\.categories add column if not exists stock_kind text not null default 'sale'/);
});

test("0021: item interno nunca à venda nem visível ao público", () => {
  assert.match(m21nc, /if new\.stock_kind = 'internal' then\s+new\.is_active := false/);
  assert.match(m21nc, /create trigger trg_products_internal_guard before insert or update on public\.products/);
  assert.match(m21nc, /on public\.products as restrictive for select to anon\s+using \(stock_kind = 'sale'\)/);
  assert.match(m21nc, /on public\.categories as restrictive for select to anon\s+using \(stock_kind = 'sale'\)/);
});

test("0021: custo/fornecedor fora da tabela pública; só escritório lê; técnico usa lista sem custo", () => {
  assert.match(m21nc, /revoke all on public\.product_stock_details from anon, authenticated;\s*grant select on public\.product_stock_details to authenticated;/);
  assert.match(m21nc, /in \('admin', 'manager', 'staff'\)[\s\S]{0,80}store_has_module\(store_id, 'stock'\)/);
  const list = m21nc.slice(m21nc.indexOf("function public.repair_list_components"), m21nc.indexOf("revoke all on function public.repair_list_components"));
  assert.ok(!/cost_price|supplier/.test(list), "lista de componentes não expõe custo nem fornecedor");
  assert.ok(!/grant[^;]*to[^;]*\banon\b/i.test(m21nc), "nada liberado a visitantes");
});

test("0021: funções com search_path, revoke explícito e papel conferido", () => {
  const defs = [...m21nc.matchAll(/create or replace function public\.(\w+)\s*\(([\s\S]*?)\)\s*(returns[\s\S]*?)\bas \$/gi)];
  assert.ok(defs.length >= 11, `funções: ${defs.length}`);
  for (const [, name, , head] of defs) {
    assert.match(head, /set search_path/i, name);
    assert.ok(new RegExp(`revoke all on function public\\.${name}\\b`, "i").test(m21nc), `${name} sem revoke`);
  }
  for (const f of ["repair_save_category", "repair_set_stock_kind"]) assert.match(m21nc.slice(m21nc.indexOf(`function public.${f}`)), /not in \('admin', 'manager'\)/, f);
  assert.match(m21nc, /current_staff_role\(\) not in \('admin', 'manager', 'staff'\) then raise exception 'Sem permissão para gerenciar o estoque/);
});

test("scripts administrativos: sem senha/token e mudanças de acesso só por funções platform_*", () => {
  const dir2 = new URL("../supabase/admin/", import.meta.url);
  for (const f of readdirSync(dir2).filter((x) => x.endsWith(".sql"))) {
    const t = readFileSync(new URL(f, dir2), "utf8");
    const code = t.replace(/--[^\n]*/g, "");
    assert.ok(!/service_role|eyJ[a-zA-Z0-9_-]{10,}|password\s*=|encrypted_password/i.test(t), `${f}: segredo/senha`);
    assert.ok(!/insert\s+into\s+auth\.|update\s+auth\.|delete\s+from\s+auth\./i.test(code), `${f}: escreve em auth.*`);
    assert.ok(!/(insert into|update|delete from)\s+public\.(store_members|profiles)\b/i.test(code), `${f}: escreve direto em vínculos`);
    assert.ok(!/user_metadata|raw_user_meta_data/i.test(code), `${f}: user_metadata`);
  }
});

// ---------------------------------------------------------------------------------------------
// 0022 — técnico não altera estoque/cadastro diretamente
// ---------------------------------------------------------------------------------------------
const m22 = sql("0022_technician_stock_guard.sql").replace(/--[^\n]*/g, "");

test("0022: funções da loja mantidas (renomeadas para __core, sem acesso pela API) e portas com o mesmo nome", () => {
  for (const f of ["adjust_stock", "admin_save_product", "set_product_status", "delete_product", "reorder_product_images"]) {
    assert.match(m22, new RegExp(`create or replace function public\\.${f}\\(`), `${f}: porta`);
    assert.match(m22, new RegExp(`perform public\\.repair_deny_technician\\(\\);\\s+return public\\.${f}__core\\(`), `${f}: recusa técnico e repassa`);
    assert.match(m22, new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to authenticated`), `${f}: grant`);
  }
  assert.match(m22, /revoke all on function public\.%s from public, anon, authenticated', replace\(f, '\(', '__core\('\)/, "núcleos sem acesso pela API");
  assert.match(m22, /if to_regprocedure\('public\.' \|\| replace\(f, '\(', '__core\('\)\) is null then/, "idempotente");
  assert.ok(!/drop\s+table|delete\s+from|truncate/i.test(m22));
});

test("0022: políticas restritivas só para o técnico (fotos e imagem de categoria)", () => {
  const pols = [...m22.matchAll(/create policy (\w+) on public\.(\w+) as restrictive for (\w+) to authenticated/g)];
  assert.equal(pols.length, 4);
  for (const p of pols) assert.ok(p[1].startsWith("repair_no_technician_"), p[1]);
  assert.equal((m22.match(/coalesce\(public\.current_staff_role\(\), ''\) <> 'technician'/g) ?? []).length, 4);
});
