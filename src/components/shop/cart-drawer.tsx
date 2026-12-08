"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback } from "react";
import { Minus, Plus, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, m } from "framer-motion";
import { useCart } from "@/lib/store/cart";
import { useShopUI } from "@/lib/store/ui";
import { formatBRL } from "@/lib/format";
import { useOverlay } from "./use-overlay";
import { variantText } from "@/lib/variant-label";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Mini sacola: abre ao tocar no ícone ou ao adicionar um produto. O pedido em si é finalizado em /carrinho. */
export function CartDrawer() {
  const open = useShopUI((s) => s.cartOpen);
  const close = useShopUI((s) => s.closeCart);
  const { items, setQty, remove } = useCart();
  const onClose = useCallback(() => close(), [close]);
  useOverlay(open, onClose);

  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  const count = items.reduce((n, i) => n + i.qty, 0);

  return (
    <AnimatePresence>
      {open && [
        <m.div key="c-ov" className="fixed inset-0 z-[90] bg-black/55" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />,
        <m.aside key="c-panel" role="dialog" aria-modal="true" aria-label="Sacola de compras"
          className="fixed inset-y-0 right-0 z-[100] flex w-full max-w-md flex-col bg-surface shadow-[var(--shadow)]"
          initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ duration: 0.45, ease: EASE }}>
          <div className="flex items-center justify-between border-b border-line px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <h2 className="sh-display text-2xl">Sacola <span className="text-muted">({count})</span></h2>
            <button type="button" aria-label="Fechar sacola" onClick={onClose} className="sh-icon-btn -mr-2"><X size={22} /></button>
          </div>

          {items.length === 0 ? (
            <div className="grid flex-1 place-items-center px-6 text-center">
              <div>
                <ShoppingBag size={40} className="mx-auto text-muted" strokeWidth={1.5} />
                <p className="sh-display mt-5 text-3xl">Sua sacola está vazia</p>
                <p className="mt-2 text-sm text-muted">Escolha seus produtos no catálogo.</p>
                <Link href="/catalogo" onClick={onClose} className="sh-btn sh-btn-primary mt-7">Ver catálogo</Link>
              </div>
            </div>
          ) : (
            <>
              <ul className="flex-1 divide-y divide-line overflow-y-auto px-5">
                <AnimatePresence initial={false}>
                  {items.map((i) => (
                    <m.li key={i.variantId} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} className="flex gap-4 overflow-hidden py-5">
                      <Link href={`/produto/${i.slug}`} onClick={onClose} className="sh-media aspect-[4/5] w-24 shrink-0">
                        {i.image && <Image src={i.image} alt={i.name} fill unoptimized={i.image.endsWith(".svg")} sizes="96px" className="object-cover" />}
                      </Link>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex justify-between gap-3">
                          <Link href={`/produto/${i.slug}`} onClick={onClose} className="text-sm font-semibold leading-snug hover:underline">{i.name}</Link>
                          <p className="shrink-0 text-sm font-semibold">{formatBRL(i.price * i.qty)}</p>
                        </div>
                        {variantText(i) && <p className="mt-0.5 text-xs text-muted">{variantText(i)}</p>}
                        <div className="mt-auto flex items-center justify-between pt-3">
                          <div className="flex items-center rounded-full border border-line">
                            <button type="button" aria-label="Diminuir quantidade" disabled={i.qty <= 1} onClick={() => setQty(i.variantId, i.qty - 1)} className="grid size-9 place-items-center transition active:scale-90 disabled:opacity-30"><Minus size={14} /></button>
                            <span className="w-7 text-center text-sm font-semibold" aria-live="polite">{i.qty}</span>
                            <button type="button" aria-label="Aumentar quantidade" disabled={i.qty >= i.max} onClick={() => setQty(i.variantId, i.qty + 1)} className="grid size-9 place-items-center transition active:scale-90 disabled:opacity-30"><Plus size={14} /></button>
                          </div>
                          <button type="button" onClick={() => remove(i.variantId)} className="sh-link text-xs font-medium text-muted hover:text-ink">Remover</button>
                        </div>
                      </div>
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
              <div className="space-y-3 border-t border-line px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted">Subtotal</span>
                  <span className="text-2xl font-black tracking-tight">{formatBRL(total)}</span>
                </div>
                <p className="text-xs text-muted">O pagamento e a entrega são combinados direto com a loja, pelo WhatsApp.</p>
                <Link href="/carrinho" onClick={onClose} className="sh-btn sh-btn-primary sh-btn-block">Finalizar pedido</Link>
                <button type="button" onClick={onClose} className="sh-btn sh-btn-outline sh-btn-block">Continuar comprando</button>
              </div>
            </>
          )}
        </m.aside>,
      ]}
    </AnimatePresence>
  );
}
