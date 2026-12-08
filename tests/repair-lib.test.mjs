// Lógica pura da assistência (sem banco): junção do dashboard, token de acompanhamento e filtros vindos da URL.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { load } = createRequire(import.meta.url)("./helpers/load-ts.cjs");
const D = load("src/lib/repair/dashboard.ts");
const P = load("src/lib/repair/public.ts");
const R = load("src/lib/repair/data.ts");

test("mergePayments soma serviços e produtos pela forma de pagamento e ordena", () => {
  const out = D.mergePayments([{ name: "PIX", total: 100, count: 2 }, { name: "Crédito", total: 50, count: 1 }], [{ name: "PIX", total: 30, count: 1 }]);
  assert.deepEqual(out, [{ name: "PIX", total: 130, count: 3 }, { name: "Crédito", total: 50, count: 1 }]);
});

test("mergeDaily alinha serviços e produtos por dia", () => {
  const out = D.mergeDaily([{ day: "2026-12-01", revenue: 10 }, { day: "2026-12-02", revenue: 0 }], [{ day: "2026-12-02", revenue: 5 }, { day: "2026-12-03", revenue: 7 }]);
  assert.deepEqual(out, [
    { day: "2026-12-01", services: 10, products: 0 },
    { day: "2026-12-02", services: 0, products: 5 },
    { day: "2026-12-03", services: 0, products: 7 },
  ]);
});

test("extractToken aceita link completo ou só o código; recusa o resto", () => {
  const t = "3f2b8c1e-9a4d-4c2b-8e7f-1a2b3c4d5e6f";
  assert.equal(P.extractToken(`https://novatech.com.br/acompanhar/${t}`), t);
  assert.equal(P.extractToken(t.toUpperCase()), t);
  assert.equal(P.extractToken("OS-0012"), null);
  assert.equal(P.extractToken("javascript:alert(1)"), null);
});

test("fmtMinutes", () => {
  assert.equal(P.fmtMinutes(null), null);
  assert.equal(P.fmtMinutes(40), "40 min");
  assert.equal(P.fmtMinutes(120), "~2 h");
  assert.equal(P.fmtMinutes(2880), "~2 dias");
});

test("parseOsFilters valida tudo que vem da URL", () => {
  assert.deepEqual(R.parseOsFilters({}), { status: "open", q: "", tecnico: "", atrasadas: false });
  assert.equal(R.parseOsFilters({ status: "delivered" }).status, "delivered");
  assert.equal(R.parseOsFilters({ status: "'; drop table x;--" }).status, "open");
  assert.equal(R.parseOsFilters({ tecnico: "abc" }).tecnico, "");
  assert.equal(R.parseOsFilters({ q: "x".repeat(200) }).q.length, 60);
  assert.ok(R.isUuid("3f2b8c1e-9a4d-4c2b-8e7f-1a2b3c4d5e6f") && !R.isUuid("1 or 1=1"));
});
