"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Check, Minus, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/public";
import { useCart } from "@/lib/store/cart";
import { formatBRL } from "@/lib/format";
import { buildWhatsAppUrl, type OrderResult } from "@/lib/whatsapp";
import { variantText } from "@/lib/variant-label";
import { friendlyError } from "@/lib/security/errors";

// Destino do "Continuar comprando": tela inicial da loja. Para mudar o destino no futuro, basta alterar aqui.
const HOME_HREF = "/";

type VariantRow = {
  id: string; stock: number; price_override: number | null;
  products: { price: number; promo_price: number | null; is_active: boolean } | null;
};

export function CartView({ whatsapp, storeId }: { whatsapp: string | null; storeId: string }) {
  const { items, setQty, remove, clear, sync } = useCart();
  const [mounted, setMounted] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; url: string } | null>(null);
  const idemKey = useRef<string>("");

  // Revalida preços e estoque com o banco
  const refresh = useCallback(async () => {
    const ids = useCart.getState().items.map((i) => i.variantId);
    if (ids.length === 0) return;
    const { data, error } = await createPublicClient()
      .from("product_variants")
      .select("id, stock, price_override, products(price, promo_price, is_active)")
      .in("id", ids);
    if (error) return;
    const rows = (data ?? []) as unknown as VariantRow[];
    const next: Record<string, { price: number; max: number }> = {};
    rows.forEach((r) => {
      if (r.products?.is_active && r.stock > 0) {
        next[r.id] = { price: r.price_override ?? r.products.promo_price ?? r.products.price, max: r.stock };
      }
    });
    const changed = useCart.getState().items.some((i) => {
      const n = next[i.variantId];
      return !n || n.price !== i.price || n.max < i.qty;
    });
    if (changed) {
      sync(next);
      setNotice("Atualizamos sua sacola: alguns preços ou estoques mudaram.");
    }
  }, [sync]);

  useEffect(() => {
    setMounted(true);
    idemKey.current = crypto.randomUUID();
    refresh();
  }, [refresh]);

  const total = items.reduce((s, i) => s + i.price * i.qty, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (sending || items.length === 0) return;
    setError(null);
    if (!whatsapp) {
      setError("O WhatsApp da loja ainda não foi configurado. Tente novamente mais tarde.");
      return;
    }
    setSending(true);
    const { data, error: rpcError } = await createPublicClient().rpc("create_order", {
      p_store_id: storeId,
      p_customer_name: name,
      p_customer_phone: phone,
      p_notes: notes,
      p_items: items.map((i) => ({ variant_id: i.variantId, quantity: i.qty })),
      p_idempotency_key: idemKey.current,
    });
    if (rpcError || !data) {
      setError(friendlyError(rpcError, "Não foi possível registrar o pedido. Tente novamente."));
      setSending(false);
      refresh();
      return;
    }
    const order = data as OrderResult;
    const url = buildWhatsAppUrl(whatsapp, order);
    clear();
    idemKey.current = crypto.randomUUID();
    setDone({ code: order.code, url });
    window.location.assign(url);
  }

  function handleClear() {
    if (sending || items.length === 0) return;
    if (!window.confirm("Remover todos os produtos da sacola?")) return;
    clear();          // esvazia a sacola (e a memória do navegador); contador e valores atualizam sozinhos
    setNotice(null);
    setError(null);
  }

  if (!mounted) return <div className="sh-wrap min-h-[60dvh] py-10" />;

  if (done) {
    return (
      <div className="sh-wrap max-w-xl py-24 text-center">
        <m.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} className="mx-auto mb-6 grid size-16 place-items-center rounded-full bg-ink text-app">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <m.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.25, duration: 0.5 }} />
          </svg>
        </m.div>
        <h1 className="sh-display text-5xl">Pedido {done.code} registrado!</h1>
        <p className="mt-4 text-muted">Abrindo o WhatsApp com a mensagem pronta. Se não abrir, toque no botão.</p>
        <a href={done.url} className="sh-btn sh-btn-primary mt-8">Abrir WhatsApp</a>
        <div className="mt-5"><Link href="/catalogo" className="sh-link text-sm font-medium">Continuar comprando</Link></div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="sh-wrap max-w-xl py-28 text-center">
        <h1 className="sh-display text-5xl">Sua sacola está vazia</h1>
        <p className="mt-4 text-muted">Escolha seus produtos no catálogo.</p>
        <Link href="/catalogo" className="sh-btn sh-btn-primary mt-8">Ver catálogo</Link>
      </div>
    );
  }

  return (
    <div className="sh-wrap pb-10 pt-8 sm:pt-12">
      <p className="sh-eyebrow mb-2">Passo 1 de 2 · Revise e envie</p>
      <h1 className="sh-display text-5xl sm:text-7xl">Sua sacola</h1>
      {notice && <p role="status" className="mt-5 border border-line bg-surface-2 p-3 text-sm font-medium">{notice}</p>}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-14">
        <ul className="divide-y divide-line border-y border-line">
          <AnimatePresence initial={false}>
            {items.map((i) => (
              <m.li key={i.variantId} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="flex gap-4 overflow-hidden py-5 sm:gap-5">
                <Link href={`/produto/${i.slug}`} className="sh-media aspect-[4/5] w-24 shrink-0 sm:w-32">
                  {i.image && <Image src={i.image} alt={i.name} fill unoptimized={i.image.endsWith(".svg")} sizes="128px" className="object-cover" />}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/produto/${i.slug}`} className="font-semibold leading-snug hover:underline">{i.name}</Link>
                      {variantText(i) && <p className="text-sm text-muted">{variantText(i)}</p>}
                    </div>
                    <p className="shrink-0 font-semibold">{formatBRL(i.price * i.qty)}</p>
                  </div>
                  <p className="text-sm text-muted">{formatBRL(i.price)} cada</p>
                  <div className="mt-auto flex items-center justify-between pt-3">
                    <div className="flex items-center rounded-full border border-line">
                      <button type="button" aria-label="Diminuir quantidade" disabled={i.qty <= 1} onClick={() => setQty(i.variantId, i.qty - 1)} className="grid size-10 place-items-center transition active:scale-90 disabled:opacity-30"><Minus size={14} /></button>
                      <span className="w-7 text-center text-sm font-semibold" aria-live="polite">{i.qty}</span>
                      <button type="button" aria-label="Aumentar quantidade" disabled={i.qty >= i.max} onClick={() => setQty(i.variantId, i.qty + 1)} className="grid size-10 place-items-center transition active:scale-90 disabled:opacity-30"><Plus size={14} /></button>
                    </div>
                    <button type="button" aria-label={`Remover ${i.name}`} onClick={() => remove(i.variantId)} className="sh-icon-btn !size-10 text-muted hover:text-ink"><Trash2 size={17} /></button>
                  </div>
                </div>
              </m.li>
            ))}
          </AnimatePresence>
        </ul>

        <form onSubmit={handleSubmit} className="h-fit space-y-4 border border-line bg-surface p-5 sm:p-6 lg:sticky lg:top-[calc(var(--sh-hdr,4rem)+1.5rem)]">
          <h2 className="sh-display text-2xl">Resumo</h2>
          <div className="flex items-baseline justify-between border-b border-line pb-4">
            <span className="text-muted">Total</span>
            <span className="text-3xl font-black tracking-tight">{formatBRL(total)}</span>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="name" className="text-sm font-medium">Seu nome</label>
            <input id="name" required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="sh-field" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="phone" className="text-sm font-medium">Seu telefone <span className="font-normal text-muted">(opcional)</span></label>
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} className="sh-field" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="notes" className="text-sm font-medium">Observações <span className="font-normal text-muted">(opcional)</span></label>
            <textarea id="notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className="sh-field" />
          </div>
          {error && <p role="alert" className="border-2 border-ink bg-surface-2 p-3 text-sm font-semibold">{error}</p>}
          <button type="submit" disabled={sending} className="sh-btn sh-btn-primary sh-btn-block">
            {sending ? "Registrando pedido..." : "Finalizar compra pelo WhatsApp"}
          </button>
          <Link href={HOME_HREF} className="sh-btn sh-btn-outline sh-btn-block">Continuar comprando</Link>
          <button type="button" onClick={handleClear} disabled={sending} className="flex w-full items-center justify-center gap-2 py-2 text-sm font-semibold text-muted transition hover:text-ink disabled:opacity-60">
            <Trash2 size={16} /> Limpar carrinho
          </button>
          <p className="flex items-start gap-2 text-xs text-muted"><ShieldCheck size={15} className="mt-px shrink-0" />Você revisa a mensagem no WhatsApp antes de enviar. O pagamento é combinado direto com a loja.</p>
        </form>
      </div>
    </div>
  );
}
