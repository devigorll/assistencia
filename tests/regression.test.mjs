// Regressão: a lógica de negócio que a auditoria NÃO deveria ter alterado continua igual.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { load } = createRequire(import.meta.url)("./helpers/load-ts.cjs");
const V = load("src/lib/admin/variants.ts");
const H = load("src/lib/hero-image.ts");
const A = load("src/lib/admin/audit.ts");
const { variantText } = load("src/lib/variant-label.ts");

const mk = (id, c, t, st) => ({ id, options: { Cor: c, Tamanho: t }, label: `${c} / ${t}`, size: t, color: c, color_hex: null, sku: null, price_override: null, stock: st, low_stock_threshold: 3, is_active: true });
const prod = { option_names: ["Cor", "Tamanho"], product_variants: [mk("1", "Preto", "P", 5), mk("2", "Preto", "M", 12), mk("3", "Preto", "G", 8), mk("4", "Branco", "P", 3), mk("5", "Branco", "M", 10), mk("6", "Azul", "G", 4)] };

test("variantes: gera combinações, ordena tamanhos, valida e monta o envio", () => {
  let d = V.setHasOptions(V.emptyDraft(), true); d = V.addOption(d, "Cor"); d = V.addOption(d, "Tamanho");
  ["Preto", "Branco", "Azul"].forEach((v) => (d = V.addValue(d, 0, v))); ["P", "M", "G", "GG"].forEach((v) => (d = V.addValue(d, 1, v)));
  assert.equal(d.rows.length, 12);
  assert.deepEqual(d.options[1].values, ["P", "M", "G", "GG"]);
  assert.equal(V.validateDraft(d), null);
  const bad = V.patchRow(V.draftFromProduct(prod), "preto|p", { stock: "-3" });
  assert.ok(V.validateDraft(bad));
});

test("variantes: edição, exclusão e conflito de estoque (expected_stock) vão no payload", () => {
  let p = V.draftFromProduct(prod);
  p = V.patchRow(p, "preto|m", { stock: "20" }); p = V.removeRow(p, "azul|g");
  const pl = V.toPayload(p);
  assert.deepEqual(pl.delete_variants, ["6"]);
  const m = pl.variants.find((v) => v.id === "2");
  assert.equal(m.stock, 20); assert.equal(m.expected_stock, 12);
});

test("hero: sorteio uniforme, limites e imagem padrão sem candidatos", () => {
  assert.equal(H.pickHeroImage([]), null);
  assert.equal(H.pickHeroImage(["a", "b"], () => 0.999999), "b");
  assert.ok(H.isValidImageUrl("https://x.supabase.co/a.jpg") && !H.isValidImageUrl("javascript:alert(1)"));
});

test("auditoria: descrição legível, sem expor segredos", () => {
  const upd = { id: 1, created_at: "", actor: "u", action: "UPDATE", table_name: "products", row_id: "x", label: "Camiseta", changes: { price: { de: "50.00", para: "5.00" } } };
  assert.equal(A.describeChanges(upd), "Preço: 50.00 → 5.00");
  const pin = { ...upd, table_name: "store_security", changes: { pin_updated_at: { de: "a", para: "b" } } };
  assert.match(A.describeChanges(pin), /código de autorização/i);
  assert.equal(A.AUDIT_TABLE.store_security, "Código de autorização");
});

test("rótulo da variante com fallback para pedidos antigos", () => {
  assert.equal(variantText({ variant_label: "Preto / M" }), "Preto / M");
  assert.equal(variantText({ variant_label: null, size: "M", color: "Preto" }), "Preto / M");
  assert.equal(variantText({ size: "", color: "" }), "");
});
