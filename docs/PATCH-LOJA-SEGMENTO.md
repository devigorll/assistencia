# Ajuste recomendado no painel da LOJA DE ROUPAS (opcional, 3 alterações pequenas)

**Por quê:** os dados já estão isolados pelo banco. Mas, sem este ajuste, se alguém da assistência entrar no endereço
do painel da **loja**, verá a interface da loja (vazia, só com dados da própria assistência). O ajuste faz o painel da
loja recusar contas de outro segmento, igual a este aplicativo já faz. **Não muda nada para os usuários da loja.**
Aplique **depois** da migration 0016 (ela cria a coluna `stores.segment`).

No projeto da loja (`loja-teste`):

**1. `src/lib/auth/require-staff.ts`** — acrescente o estado novo ao tipo:
```ts
  | { state: "store-suspended"; user: User }
  | { state: "wrong-app"; user: User }          // ← nova linha
```
troque a consulta do perfil:
```ts
    .select("id, full_name, role, is_active, store_id, stores(is_active, segment)")
```
e logo depois da linha `if (store && store.is_active === false) return { state: "store-suspended", user };` acrescente:
```ts
  // Conta de outro segmento (ex.: assistência técnica) tentando entrar no painel da loja de roupas
  const segment = (profile as unknown as { stores: { segment?: string } | null }).stores?.segment;
  if (segment && segment !== "apparel") return { state: "wrong-app", user };
```

**2. `src/app/admin/acesso-negado/page.tsx`** — acrescente a mensagem dentro de `reasons`:
```ts
    "wrong-app": "Esta conta pertence a outro aplicativo da plataforma e não tem acesso a este painel.",
```

**3. Teste:** `npm run build` e entre no painel da loja com uma conta da assistência → deve abrir "Acesso negado".
Contas da loja continuam entrando normalmente.
