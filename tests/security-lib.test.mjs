import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { load } = createRequire(import.meta.url)("./helpers/load-ts.cjs");
const { friendlyError, loginError } = load("src/lib/security/errors.ts");
const { safeHttpUrl, whatsappHref, escapeLike } = load("src/lib/security/urls.ts");

test("friendlyError: regra de negócio em português passa como está", () => {
  assert.equal(friendlyError(new Error("Estoque insuficiente: Camiseta (Preto / M) tem apenas 2 unidade(s).")), "Estoque insuficiente: Camiseta (Preto / M) tem apenas 2 unidade(s).");
  assert.equal(friendlyError({ message: "Código incorreto." }), "Código incorreto.");
});

test("friendlyError: mensagens técnicas nunca chegam ao usuário", () => {
  const leaks = [
    'new row violates row-level security policy for table "products"',
    'duplicate key value violates unique constraint "variants_product_option_key"',
    'relation "public.orders" does not exist',
    'column "pin_hash" does not exist',
    "permission denied for table store_security",
    "JWT expired",
    "TypeError: undefined is not a function at foo.ts:12",
    "x".repeat(400),
  ];
  for (const m of leaks) {
    const out = friendlyError(new Error(m));
    for (const secret of ["products", "variants_product_option_key", "public.orders", "pin_hash", "store_security", "foo.ts"]) assert.ok(!out.includes(secret), `vazou "${secret}" em: ${out}`);
  }
  assert.match(friendlyError({ message: "x", code: "42501" }), /permissão/);
  assert.match(friendlyError(new Error("Failed to fetch")), /conexão/);
  assert.match(friendlyError(new Error("JWT expired")), /sessão expirou/);
  assert.equal(friendlyError(null), "Não foi possível concluir a operação. Tente novamente.");
  assert.equal(friendlyError(undefined, "padrão"), "padrão");
});

test("loginError: não revela se o e-mail existe nem se está confirmado", () => {
  const a = loginError("Invalid login credentials");
  const b = loginError("Email not confirmed");
  const c = loginError("User not found");
  assert.equal(a, b); assert.equal(b, c);
  assert.match(loginError("email rate limit exceeded"), /Muitas tentativas/);
});

test("safeHttpUrl: só http(s), sem credenciais", () => {
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>1</script>", "vbscript:x", "//evil.com", "ftp://x/y", "https://user:pass@evil.com", "", "   ", null, undefined, 42, "https://" + "a".repeat(600) + ".com"])
    assert.equal(safeHttpUrl(bad), null, String(bad));
  assert.equal(safeHttpUrl("https://instagram.com/loja"), "https://instagram.com/loja");
  assert.equal(safeHttpUrl("  http://exemplo.com/x?y=1 "), "http://exemplo.com/x?y=1");
});

test("whatsappHref: só dígitos (8 a 15)", () => {
  assert.equal(whatsappHref("+55 (11) 91234-5678"), "https://wa.me/5511912345678");
  assert.equal(whatsappHref("javascript:alert(1)"), null);
  assert.equal(whatsappHref("123"), null);
  assert.equal(whatsappHref(null), null);
});

test("escapeLike: curingas viram texto literal", () => {
  assert.equal(escapeLike("50%_off\\"), "50\\%\\_off\\\\");
  assert.equal(escapeLike("camiseta"), "camiseta");
});
