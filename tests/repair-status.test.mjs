// A máquina de estados da OS existe em DOIS lugares: no banco (autoridade) e no TypeScript (só para mostrar botões).
// Este teste falha se os dois divergirem.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { load } = createRequire(import.meta.url)("./helpers/load-ts.cjs");
const S = load("src/lib/repair/status.ts");
const sql = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const m19 = sql("0019_service_orders_functions.sql");
const m18 = sql("0018_service_orders_tables.sql");
const list = (s) => [...s.matchAll(/'(\w+)'/g)].map((x) => x[1]);

test("transições do TypeScript = função SQL repair_allowed_transitions", () => {
  const fn = m19.slice(m19.indexOf("function public.repair_allowed_transitions"), m19.indexOf("revoke all on function public.repair_allowed_transitions"));
  const sqlMap = {};
  for (const m of fn.matchAll(/when '(\w+)'\s+then array\[([^\]]*)\]/g)) sqlMap[m[1]] = list(m[2]).sort();
  for (const s of S.STATUSES) assert.deepEqual([...(S.TRANSITIONS[s] ?? [])].sort(), sqlMap[s] ?? [], `status ${s}`);
});

test("lista de status do TypeScript = CHECK da tabela service_orders", () => {
  const m = m18.match(/status\s+text not null default 'awaiting_evaluation'\s+check \(status in \(([^)]*)\)/);
  assert.ok(m, "CHECK de status não encontrado");
  assert.deepEqual(list(m[1]).sort(), [...S.STATUSES].sort());
});

test("alvos do técnico = lista da função de transição", () => {
  const m = m19.match(/v_role = 'technician' and not \(p_to = any \(array\[([^\]]*)\]/);
  assert.ok(m);
  assert.deepEqual(list(m[1]).sort(), [...S.TECHNICIAN_TARGETS].sort());
});

test("todo status tem rótulo, texto ao cliente, cor e tipo", () => {
  for (const s of S.STATUSES) for (const k of ["STATUS_LABEL", "STATUS_SHORT", "STATUS_CUSTOMER_TEXT", "STATUS_TONE", "STATUS_KIND"]) assert.ok(S[k][s], `${k}.${s}`);
});

test("grafo: tudo é alcançável a partir da abertura; entregue/cancelado são finais; ninguém vai para si mesmo", () => {
  const seen = new Set(["awaiting_evaluation"]); const q = ["awaiting_evaluation"];
  while (q.length) for (const n of S.TRANSITIONS[q.shift()]) if (!seen.has(n)) { seen.add(n); q.push(n); }
  assert.deepEqual([...seen].sort(), [...S.STATUSES].sort());
  assert.deepEqual(S.TRANSITIONS.delivered, []); assert.deepEqual(S.TRANSITIONS.cancelled, []);
  for (const s of S.STATUSES) assert.ok(!S.TRANSITIONS[s].includes(s));
  assert.ok(!S.TRANSITIONS.completed.includes("cancelled"), "não cancela depois de concluída");
});

test("helpers: técnico só vê o que pode; aprovação obrigatória antes do reparo", () => {
  assert.deepEqual(S.nextStatuses("awaiting_approval", "technician").sort(), ["awaiting_parts", "in_repair"]);
  assert.deepEqual(S.nextStatuses("completed", "technician"), ["in_repair"]);
  assert.ok(S.nextStatuses("completed", "staff").includes("delivered"));
  assert.ok(S.needsApproval("awaiting_approval", "in_repair") && !S.needsApproval("awaiting_parts", "in_repair"));
  assert.ok(S.itemsEditable("in_repair") && !S.itemsEditable("completed") && !S.itemsEditable("delivered"));
  assert.equal(S.progressIndex("cancelled"), -1);
  assert.equal(S.progressIndex("awaiting_parts"), S.PROGRESS_STEPS.indexOf("in_repair"));
});
