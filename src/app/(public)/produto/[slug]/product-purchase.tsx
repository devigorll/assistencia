"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { AnimatePresence, m } from "framer-motion";
import type { Product } from "@/lib/catalog";
import { formatBRL } from "@/lib/format";
import { useCart } from "@/lib/store/cart";
import { useShopUI } from "@/lib/store/ui";

export function ProductPurchase({ product, image }: { product: Product; image: string | null }) {
  const variants = product.product_variants;
  // Opções do produto (ex.: Cor, Tamanho, Modelo). Produto simples = nenhuma. Produtos antigos usam Cor e Tamanho.
  const names = useMemo(() => {
    const n = product.option_names ?? [];
    if (n.length > 0) return n;
    return variants.some((v) => v.color || v.size) ? ["Cor", "Tamanho"] : [];
  }, [product.option_names, variants]);
  const legacy = !(product.option_names ?? []).length;
  const valuesOf = useMemo(
    () => (v: (typeof variants)[number]) => names.map((n, i) => (legacy ? (i === 0 ? v.color : v.size) : v.options?.[n] ?? "")),
    [names, legacy]
  );
  const optionValues = useMemo(
    () => names.map((_, i) => [...new Set(variants.map((v) => valuesOf(v)[i]).filter(Boolean))]),
    [names, variants, valuesOf]
  );
  const swatch = useMemo(() => {
    const ci = names.findIndex((n) => /^(cor|cores|color)$/i.test(n));
    const map = new Map<string, string | null>();
    if (ci >= 0) variants.forEach((v) => { const val = valuesOf(v)[ci]; if (val && !map.get(val)) map.set(val, v.color_hex); });
    return { ci, map };
  }, [names, variants, valuesOf]);

  const firstAvail = variants.find((v) => v.stock > 0) ?? variants[0];
  const [sel, setSel] = useState<string[]>(() => (firstAvail ? valuesOf(firstAvail) : []));
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [stuck, setStuck] = useState(false); // barra fixa de compra no celular
  const add = useCart((s) => s.add);
  const openCart = useShopUI((s) => s.openCart);
  const ctaRef = useRef<HTMLDivElement>(null);

  const matches = (v: (typeof variants)[number], values: string[]) => valuesOf(v).every((x, i) => x === values[i]);
  const variant = names.length === 0 ? variants[0] : variants.find((v) => matches(v, sel));
  const stock = variant?.stock ?? 0;
  const soldOut = variants.every((v) => v.stock === 0);
  const unit = variant?.price_override ?? product.promo_price ?? product.price;
  const labelText = variant?.label || sel.filter(Boolean).join(" / ");

  /** O valor está disponível se existe uma variação com ele (e com as outras escolhas atuais) em estoque. */
  const available = (i: number, value: string) =>
    variants.some((v) => v.stock > 0 && valuesOf(v)[i] === value && valuesOf(v).every((x, j) => j === i || x === sel[j]));
  const reachable = (i: number, value: string) => variants.some((v) => v.stock > 0 && valuesOf(v)[i] === value);

  function choose(i: number, value: string) {
    setQty(1);
    const next = sel.map((x, j) => (j === i ? value : x));
    if (variants.some((v) => matches(v, next) && v.stock > 0)) { setSel(next); return; }
    // combinação indisponível: aproxima da mais parecida que tenha estoque
    const best = variants
      .filter((v) => v.stock > 0 && valuesOf(v)[i] === value)
      .sort((a, b) => valuesOf(b).filter((x, j) => x === next[j]).length - valuesOf(a).filter((x, j) => x === next[j]).length)[0];
    setSel(best ? valuesOf(best) : next);
  }

  useEffect(() => {
    const el = ctaRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [soldOut]);

  function handleAdd() {
    if (!variant || stock === 0) return;
    add({ variantId: variant.id, slug: product.slug, name: product.name, label: labelText, price: unit, qty, max: stock, image });
    setAdded(true);
    openCart(); // mostra a sacola com o item recém-adicionado
    setTimeout(() => setAdded(false), 1600);
  }

  if (soldOut) {
    return <p className="border border-line bg-surface-2 p-5 font-medium">Produto esgotado. Em breve teremos reposição!</p>;
  }

  const cta = (
    <AnimatePresence mode="wait" initial={false}>
      <m.span key={added ? "ok" : "add"} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: 0.2 }} className="flex items-center justify-center gap-2">
        {added ? <><Check size={18} /> Adicionado</> : "Adicionar à sacola"}
      </m.span>
    </AnimatePresence>
  );

  return (
    <div className="space-y-7">
      <p className="flex items-baseline gap-3 text-2xl font-bold">
        {formatBRL(unit)}
        {!variant?.price_override && product.promo_price && <span className="text-base font-normal text-muted line-through">{formatBRL(product.price)}</span>}
      </p>

      {names.map((name, i) => {
        const isColor = i === swatch.ci;
        return (
          <fieldset key={name}>
            <legend className="mb-3 text-sm font-semibold">{name} <span className="font-normal text-muted">· {sel[i]}</span></legend>
            <div className={isColor ? "flex flex-wrap gap-3" : "flex flex-wrap gap-2"}>
              {optionValues[i].map((value) => {
                const ok = reachable(i, value);
                const soft = ok && !available(i, value); // existe, mas não com as outras escolhas atuais
                return isColor ? (
                  <button key={value} type="button" disabled={!ok} aria-label={`${value}${ok ? "" : " (esgotada)"}`} aria-pressed={sel[i] === value} title={value}
                    onClick={() => choose(i, value)} style={{ backgroundColor: swatch.map.get(value) ?? "#cccccc" }}
                    className={`size-10 rounded-full border border-line transition active:scale-90 disabled:opacity-30 ${sel[i] === value ? "ring-2 ring-ink ring-offset-2 ring-offset-app" : "hover:scale-110"} ${soft ? "opacity-60" : ""}`} />
                ) : (
                  <button key={value} type="button" disabled={!ok} aria-pressed={sel[i] === value} onClick={() => choose(i, value)}
                    className={`sh-chip !rounded-lg !min-h-12 min-w-14 ${soft ? "opacity-60" : ""}`}>{value}</button>
                );
              })}
            </div>
          </fieldset>
        );
      })}

      <p className="text-sm text-muted" aria-live="polite">
        {!variant ? "Esta combinação não está disponível." : stock === 0 ? "Esta combinação está esgotada." : stock <= 3 ? `Restam apenas ${stock} unidades.` : `${stock} unidades disponíveis.`}
      </p>

      <div ref={ctaRef} className="flex items-center gap-3">
        <div className="flex items-center rounded-full border border-line">
          <button type="button" aria-label="Diminuir quantidade" disabled={qty <= 1} onClick={() => setQty(qty - 1)} className="grid size-12 place-items-center transition active:scale-90 disabled:opacity-30"><Minus size={16} /></button>
          <span className="w-8 text-center font-semibold" aria-live="polite">{qty}</span>
          <button type="button" aria-label="Aumentar quantidade" disabled={qty >= stock} onClick={() => setQty(qty + 1)} className="grid size-12 place-items-center transition active:scale-90 disabled:opacity-30"><Plus size={16} /></button>
        </div>
        <button type="button" onClick={handleAdd} disabled={!variant || stock === 0} className="sh-btn sh-btn-primary !min-h-12 flex-1 overflow-hidden">{cta}</button>
      </div>

      {/* Celular: barra de compra fixa quando o botão principal sai da tela */}
      <AnimatePresence>
        {stuck && (
          <m.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-line bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{product.name}</p>
              <p className="text-sm text-muted">{formatBRL(unit)}{labelText ? ` · ${labelText}` : ""}</p>
            </div>
            <button type="button" onClick={handleAdd} disabled={!variant || stock === 0} className="sh-btn sh-btn-primary ml-auto shrink-0">Adicionar</button>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
