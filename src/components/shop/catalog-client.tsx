"use client";

import { useCallback, useDeferredValue, useMemo, useState, type CSSProperties } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { ProductCard } from "./product-card";
import { useOverlay } from "./use-overlay";
import { basePrice } from "@/lib/product-utils";
import type { Product } from "@/lib/catalog";

type Category = { id: string; name: string; slug: string };
export type CatalogFilters = { q: string; categoria: string; tamanho: string; cor: string; min: string; max: string; ordem: string };

const DEFAULTS: CatalogFilters = { q: "", categoria: "", tamanho: "", cor: "", min: "", max: "", ordem: "novidades" };
const EASE = [0.22, 1, 0.36, 1] as const;

type PanelProps = {
  f: CatalogFilters; update: (p: Partial<CatalogFilters>) => void;
  sizes: string[]; colors: [string, string | null][];
};

function FilterPanel({ f, update, sizes, colors }: PanelProps) {
  return (
    <div className="space-y-8">
      {sizes.length > 0 && <fieldset>
        <legend className="sh-eyebrow mb-3 !text-ink">Tamanho</legend>
        <div className="flex flex-wrap gap-2">
          {sizes.map((s) => (
            <button key={s} type="button" aria-pressed={f.tamanho === s} onClick={() => update({ tamanho: f.tamanho === s ? "" : s })} className="sh-chip !min-h-10 !px-4">{s}</button>
          ))}
        </div>
      </fieldset>}

      {colors.length > 0 && <fieldset>
        <legend className="sh-eyebrow mb-3 !text-ink">Cor</legend>
        <div className="flex flex-wrap gap-3">
          {colors.map(([name, hex]) => (
            <button key={name} type="button" title={name} aria-label={name} aria-pressed={f.cor === name} onClick={() => update({ cor: f.cor === name ? "" : name })}
              style={{ backgroundColor: hex ?? "#cccccc" }}
              className={`size-9 rounded-full border border-line transition active:scale-90 ${f.cor === name ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "hover:scale-110"}`} />
          ))}
        </div>
        {f.cor && <p className="mt-2 text-sm text-muted">{f.cor}</p>}
      </fieldset>}

      <fieldset>
        <legend className="sh-eyebrow mb-3 !text-ink">Preço (R$)</legend>
        <div className="grid grid-cols-2 gap-3">
          <input type="number" min="0" inputMode="numeric" value={f.min} onChange={(e) => update({ min: e.target.value })} placeholder="Mínimo" aria-label="Preço mínimo" className="sh-field" />
          <input type="number" min="0" inputMode="numeric" value={f.max} onChange={(e) => update({ max: e.target.value })} placeholder="Máximo" aria-label="Preço máximo" className="sh-field" />
        </div>
      </fieldset>
    </div>
  );
}

export function CatalogClient({ products, categories, initial }: { products: Product[]; categories: Category[]; initial: CatalogFilters }) {
  const [f, setF] = useState<CatalogFilters>(initial);
  const [sheet, setSheet] = useState(false);
  const d = useDeferredValue(f);
  const stale = d !== f;
  const closeSheet = useCallback(() => setSheet(false), []);
  useOverlay(sheet, closeSheet);

  const sizes = useMemo(() => [...new Set(products.flatMap((p) => p.product_variants.map((v) => v.size)))].filter(Boolean), [products]);
  const colors = useMemo(() => {
    const map = new Map<string, string | null>();
    products.forEach((p) => p.product_variants.forEach((v) => { if (v.color && !map.get(v.color)) map.set(v.color, v.color_hex); }));
    return [...map] as [string, string | null][];
  }, [products]);

  const list = useMemo(() => {
    const q = d.q.trim().toLowerCase();
    const min = Number(d.min), max = Number(d.max);
    const r = products.filter((p) =>
      (!q || p.name.toLowerCase().includes(q)) &&
      (!d.categoria || p.categories?.slug === d.categoria) &&
      (!d.tamanho || p.product_variants.some((v) => v.size === d.tamanho && v.stock > 0)) &&
      (!d.cor || p.product_variants.some((v) => v.color === d.cor && v.stock > 0)) &&
      (!d.min || basePrice(p) >= min) &&
      (!d.max || basePrice(p) <= max)
    );
    if (d.ordem === "menor") return [...r].sort((a, b) => basePrice(a) - basePrice(b));
    if (d.ordem === "maior") return [...r].sort((a, b) => basePrice(b) - basePrice(a));
    return r; // "novidades": a lista já vem ordenada por data de criação
  }, [products, d]);

  function update(patch: Partial<CatalogFilters>) {
    const next = { ...f, ...patch };
    setF(next);
    const qs = new URLSearchParams();
    (Object.keys(next) as (keyof CatalogFilters)[]).forEach((k) => {
      if (next[k] && next[k] !== DEFAULTS[k]) qs.set(k, next[k]);
    });
    const s = qs.toString();
    window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
  }

  function clearAll() { setF(DEFAULTS); window.history.replaceState(null, "", window.location.pathname); }

  const hasFilters = (Object.keys(DEFAULTS) as (keyof CatalogFilters)[]).some((k) => f[k] !== DEFAULTS[k]);
  const sideCount = [f.tamanho, f.cor, f.min, f.max].filter(Boolean).length;
  const category = categories.find((c) => c.slug === f.categoria);

  const active: { key: keyof CatalogFilters; label: string }[] = [
    f.q && { key: "q" as const, label: `“${f.q}”` },
    f.tamanho && { key: "tamanho" as const, label: `Tam. ${f.tamanho}` },
    f.cor && { key: "cor" as const, label: f.cor },
    f.min && { key: "min" as const, label: `A partir de R$ ${f.min}` },
    f.max && { key: "max" as const, label: `Até R$ ${f.max}` },
  ].filter(Boolean) as { key: keyof CatalogFilters; label: string }[];

  return (
    <div>
      <div className="sh-wrap pb-6 pt-8 sm:pt-12">
        <p className="sh-eyebrow mb-2">Catálogo</p>
        <h1 className="sh-display text-5xl sm:text-7xl">{category?.name ?? "Todos os produtos"}</h1>
      </div>

      {/* Barra fixa: busca, filtros, ordenação e categorias (acompanha o cabeçalho que se esconde ao rolar) */}
      <div className="sticky top-[var(--sh-hdr,4rem)] z-30 border-y border-line bg-surface/90 backdrop-blur-md transition-[top] duration-300 ease-brand">
        <div className="sh-wrap space-y-3 py-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <label className="relative min-w-0 flex-1 sm:max-w-sm">
              <span className="sr-only">Buscar produto</span>
              <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input value={f.q} onChange={(e) => update({ q: e.target.value })} placeholder="Buscar produto" className="sh-field !min-h-11 !rounded-full pl-10" />
            </label>
            <button type="button" onClick={() => setSheet(true)} className="sh-btn sh-btn-outline !min-h-11 !px-4 lg:hidden">
              <SlidersHorizontal size={16} /> Filtros{sideCount > 0 && <span className="grid size-5 place-items-center rounded-full bg-ink text-[11px] text-app">{sideCount}</span>}
            </button>
            <select value={f.ordem} onChange={(e) => update({ ordem: e.target.value })} aria-label="Ordenar por" className="sh-field !min-h-11 !w-auto !rounded-full pr-8 sm:ml-auto">
              <option value="novidades">Novidades</option>
              <option value="menor">Menor preço</option>
              <option value="maior">Maior preço</option>
            </select>
          </div>
          <div className="sh-hide-scroll -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <button type="button" className="sh-chip" aria-pressed={!f.categoria} onClick={() => update({ categoria: "" })}>Todos</button>
            {categories.map((c) => (
              <button key={c.id} type="button" className="sh-chip" aria-pressed={f.categoria === c.slug} onClick={() => update({ categoria: c.slug })}>{c.name}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="sh-wrap grid gap-10 pt-6 lg:grid-cols-[15rem_1fr] xl:grid-cols-[17rem_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-[calc(var(--sh-hdr,4rem)+9rem)] max-h-[calc(100dvh-12rem)] overflow-y-auto pb-6 pr-2">
            <FilterPanel f={f} update={update} sizes={sizes} colors={colors} />
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
            <span className="mr-1 text-muted">{list.length} {list.length === 1 ? "produto" : "produtos"}</span>
            {active.map((a) => (
              <button key={a.key} type="button" onClick={() => update({ [a.key]: "" } as Partial<CatalogFilters>)} aria-label={`Remover filtro ${a.label}`}
                className="sh-chip !min-h-8 gap-1.5 !px-3 !text-xs">{a.label}<X size={12} /></button>
            ))}
            {hasFilters && <button type="button" onClick={clearAll} className="sh-link ml-1 text-xs font-semibold">Limpar tudo</button>}
          </div>

          <div className={`transition-opacity duration-200 ${stale ? "opacity-60" : "opacity-100"}`}>
            {list.length === 0 ? (
              <div className="py-24 text-center">
                <p className="sh-display text-4xl">Nada por aqui</p>
                <p className="mt-3 text-muted">Nenhum produto encontrado. Tente remover alguns filtros.</p>
                {hasFilters && <button type="button" onClick={clearAll} className="sh-btn sh-btn-primary mt-7">Limpar filtros</button>}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-3 xl:grid-cols-4">
                {list.map((p, i) => (
                  <div key={p.id} className="sh-in" style={{ "--i": i % 12 } as CSSProperties}>
                    <ProductCard product={p} priority={i < 4} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filtros no celular/tablet: gaveta inferior */}
      <AnimatePresence>
        {sheet && [
          <m.div key="f-ov" className="fixed inset-0 z-[90] bg-black/55 lg:hidden" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={closeSheet} />,
          <m.div key="f-sheet" role="dialog" aria-modal="true" aria-label="Filtros"
            className="fixed inset-x-0 bottom-0 z-[100] flex max-h-[88dvh] flex-col rounded-t-2xl bg-surface shadow-[var(--shadow)] lg:hidden"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: 0.4, ease: EASE }}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="sh-display text-2xl">Filtros</h2>
              <button type="button" aria-label="Fechar filtros" onClick={closeSheet} className="sh-icon-btn -mr-2"><X size={22} /></button>
            </div>
            <div className="overflow-y-auto px-5 py-6"><FilterPanel f={f} update={update} sizes={sizes} colors={colors} /></div>
            <div className="flex gap-3 border-t border-line px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
              {sideCount > 0 && <button type="button" onClick={() => update({ tamanho: "", cor: "", min: "", max: "" })} className="sh-btn sh-btn-outline">Limpar</button>}
              <button type="button" onClick={closeSheet} className="sh-btn sh-btn-primary flex-1">Ver {list.length} {list.length === 1 ? "produto" : "produtos"}</button>
            </div>
          </m.div>,
        ]}
      </AnimatePresence>
    </div>
  );
}
