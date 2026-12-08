// NovaTech: WhatsApp, busca de peças da OS e regras do estoque interno (funções puras, sem banco)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { load } = createRequire(import.meta.url)("./helpers/load-ts.cjs");
const W = load("src/lib/whatsapp.ts");
const R = load("src/lib/repair/data.ts");
const S = load("src/lib/admin/stock.ts");

test("WhatsApp: número da NovaTech vira link oficial com DDI 55, em qualquer formato cadastrado", () => {
  for (const n of ["11984079841", "(11) 98407-9841", "5511984079841", "+55 11 98407-9841"]) {
    assert.equal(W.whatsappChatUrl(n), "https://wa.me/5511984079841");
  }
  assert.equal(W.whatsappChatUrl(""), null);
  assert.equal(W.whatsappChatUrl("123"), null);
  assert.equal(W.whatsappChatUrl(null), null);
});

test("WhatsApp: mensagem pronta codificada na URL (acentos, & e quebra de linha)", () => {
  const u = W.whatsappChatUrl("11984079841", W.waText.product("NovaTech", "Capa & película"));
  assert.ok(u.startsWith("https://wa.me/5511984079841?text="));
  assert.equal(decodeURIComponent(u.split("?text=")[1]), 'Olá, NovaTech! Tenho interesse no produto "Capa & película". Está disponível?');
  assert.match(W.waText.order("NovaTech", "OS-0007"), /OS-0007/);
});

const parts = [
  { id: "1", label: "Tela iPhone 11 (incell)", stock: 3, price: 0, kind: "internal", compatibility: "iPhone 11, iPhone XR", category: "Telas" },
  { id: "2", label: "Bateria Moto G8", stock: 0, price: 0, kind: "internal", compatibility: "Moto G8 / G8 Play", category: "Baterias" },
  { id: "3", label: "Película 3D iPhone 11", stock: 10, price: 39.9, kind: "sale", compatibility: null, category: null },
];

test("busca de peça na OS: por compatibilidade, sem acento, vários termos e por tipo", () => {
  assert.deepEqual(R.filterParts(parts, "xr").map((p) => p.id), ["1"]);
  assert.deepEqual(R.filterParts(parts, "iphone 11", "internal").map((p) => p.id), ["1"]);
  assert.deepEqual(R.filterParts(parts, "iphone 11", "sale").map((p) => p.id), ["3"]);
  assert.deepEqual(R.filterParts(parts, "BATERIA g8").map((p) => p.id), ["2"]);
  assert.deepEqual(R.filterParts(parts, "", "internal").map((p) => p.id), ["1", "2"]);
  assert.equal(R.filterParts(parts, "", "all", 2).length, 2);
});

test("lista de peças: internos primeiro, sem duplicar a mesma variação", () => {
  const merged = R.mergeParts([parts[0]], [{ id: "1", label: "dup", price: 1, stock: 1 }, { id: "9", label: "Cabo", price: 30, stock: 5 }]);
  assert.deepEqual(merged.map((p) => [p.id, p.kind]), [["1", "internal"], ["9", "sale"]]);
});

test("estoque interno: situação, reposição e custo", () => {
  const mk = (stock, min, active = true) => ({ product_variants: [{ id: "v", stock, low_stock_threshold: min, sku: null, label: "", is_active: active }] });
  assert.deepEqual(S.componentStock(mk(5, 2)), { total: 5, min: 2, out: false, low: false, restock: false });
  assert.equal(S.componentStock(mk(2, 2)).restock, true);
  assert.equal(S.componentStock(mk(0, 1)).out, true);
  assert.equal(S.componentStock(mk(9, 1, false)).total, 0, "variação inativa não conta");
  assert.equal(S.parseCost("180,00"), 180);
  assert.equal(S.parseCost("1.234,56"), 1234.56);
  assert.equal(S.parseCost("18.5"), 18.5);
  assert.equal(S.parseCost(""), null);
  assert.ok(Number.isNaN(S.parseCost("abc")));
  assert.ok(Number.isNaN(S.parseCost("-3")));
});

test("identidade NovaTech: favicon, logo e paleta azul escura aplicados (sem a marca anterior)", () => {
  const icon = readFileSync(new URL("../src/app/icon.svg", import.meta.url), "utf8");
  assert.match(icon, /aria-label="NovaTech"/);
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /--accent: #1b3fa0;/);
  assert.ok(!/#5b8cff|#22b8e0|#1257ff/i.test(css), "sem o azul-claro/ciano anterior");
  const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /NovaTech Assistência Técnica/);
  assert.match(css, /\.adm-input \{ font-size: 0\.875rem; \}/, "campo com 16px no celular e 14px a partir de 640px");
});
