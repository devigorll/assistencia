import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { load } = createRequire(import.meta.url)("./helpers/load-ts.cjs");
const { storeHeaders } = load("src/lib/supabase/store-headers.ts");

test("cabeçalhos da empresa: valores válidos são enviados normalizados", () => {
  assert.deepEqual(storeHeaders("Ligado-Demo", "ligado.com.br:443"), { "x-store-slug": "ligado-demo", "x-store-host": "ligado.com.br" });
});
test("cabeçalhos da empresa: vazios ou inválidos não são enviados", () => {
  assert.deepEqual(storeHeaders(undefined, null), {});
  assert.deepEqual(storeHeaders("x'; drop", "a b"), {});
  assert.deepEqual(storeHeaders("a".repeat(81), ""), {});
});
