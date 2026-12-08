"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, MessageCircle, Search, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, m } from "framer-motion";
import { BrandLogo } from "@/components/brand/brand-mark";
import { ThemeToggle } from "./theme-toggle";
import { CartDrawer } from "./cart-drawer";
import { useOverlay } from "./use-overlay";
import { useCart } from "@/lib/store/cart";
import { useShopUI } from "@/lib/store/ui";

type Cat = { id: string; name: string; slug: string };

const EASE = [0.22, 1, 0.36, 1] as const;

export function Header({ storeName, categories, announcement, whatsappUrl }: { storeName: string; categories: Cat[]; announcement?: string | null; whatsappUrl?: string | null }) {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const searchRef = useRef<HTMLInputElement>(null);
  const count = useCart((s) => s.items.reduce((n, i) => n + i.qty, 0));
  const openCart = useShopUI((s) => s.openCart);

  const closeMenu = useCallback(() => setMenu(false), []);
  const closeSearch = useCallback(() => setSearch(false), []);
  useOverlay(menu, closeMenu);
  useOverlay(search, closeSearch);

  useEffect(() => setMounted(true), []);
  useEffect(() => { setMenu(false); setSearch(false); }, [pathname]);
  useEffect(() => { if (search) searchRef.current?.focus(); }, [search]);

  // Esconde o cabeçalho ao rolar para baixo e mostra ao rolar para cima (mais área útil, principalmente no celular).
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const apply = (h: boolean) => {
      setHidden((cur) => (cur === h ? cur : h));
      document.documentElement.style.setProperty("--sh-hdr", h ? "0px" : "4rem");
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - last;
        if (y < 80) apply(false);
        else if (dy > 8) apply(true);
        else if (dy < -8) apply(false);
        if (Math.abs(dy) > 8 || y < 80) last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); document.documentElement.style.removeProperty("--sh-hdr"); };
  }, []);

  const links = [
    { href: "/servicos", label: "Serviços" },
    { href: "/catalogo", label: "Produtos" },
    { href: "/acompanhar", label: "Acompanhar OS" },
  ];
  const showHeader = !hidden || menu || search;

  return (
    <>
      {announcement && (
        <div className="sh-dark px-4 py-2 text-center text-xs font-medium tracking-wide">
          {announcement}
        </div>
      )}

      <header className={`sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md transition-transform duration-300 ease-brand ${showHeader ? "translate-y-0" : "-translate-y-full"}`}>
        <div className="sh-wrap flex h-16 items-center gap-1">
          <button type="button" aria-label="Abrir menu" aria-expanded={menu} onClick={() => setMenu(true)} className="sh-icon-btn -ml-2 lg:hidden"><Menu size={22} /></button>

          <Link href="/" className="flex items-center text-[1.35rem] transition-opacity hover:opacity-80" aria-label={`${storeName}: página inicial`}>
            <BrandLogo name={storeName} size={30} />
          </Link>

          <nav aria-label="Principal" className="mx-auto hidden items-center gap-8 px-6 text-sm font-semibold lg:flex">
            {links.map((l) => <Link key={l.href} href={l.href} className="sh-link">{l.label}</Link>)}
            <Link href="/solicitar" className="sh-btn sh-btn-primary !min-h-10 !px-5 !text-sm">Solicitar orçamento</Link>
          </nav>

          <div className="ml-auto flex items-center lg:ml-0">
            <button type="button" aria-label="Buscar produtos" aria-expanded={search} onClick={() => setSearch(true)} className="sh-icon-btn"><Search size={20} /></button>
            <ThemeToggle />
            <button type="button" aria-label={`Abrir sacola, ${mounted ? count : 0} itens`} onClick={openCart} className="sh-icon-btn relative">
              <ShoppingBag size={20} />
              <AnimatePresence>
                {mounted && count > 0 && (
                  <m.span key={count} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 22 }}
                    className="absolute right-0 top-0.5 grid min-w-[1.15rem] place-items-center rounded-full bg-ink px-1 text-[10px] font-bold leading-[1.15rem] text-app">
                    {count}
                  </m.span>
                )}
              </AnimatePresence>
            </button>
          </div>
        </div>
      </header>

      {/* Busca: painel que desce do topo */}
      <AnimatePresence>
        {search && [
          <m.div key="s-ov" className="fixed inset-0 z-[90] bg-black/55" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={closeSearch} />,
          <m.div key="s-panel" role="dialog" aria-modal="true" aria-label="Buscar produtos"
            className="fixed inset-x-0 top-0 z-[100] bg-surface pb-8 pt-[max(1rem,env(safe-area-inset-top))] shadow-[var(--shadow)]"
            initial={{ y: "-100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={{ duration: 0.4, ease: EASE }}>
            <div className="sh-wrap">
              <div className="flex items-center gap-2">
                <form action="/catalogo" className="relative flex-1">
                  <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
                  <input ref={searchRef} name="q" placeholder="Buscar produtos" aria-label="Buscar produtos" autoComplete="off" className="sh-field !min-h-14 !rounded-full pl-12 text-base" />
                </form>
                <button type="button" aria-label="Fechar busca" onClick={closeSearch} className="sh-icon-btn"><X size={22} /></button>
              </div>
              {categories.length > 0 && (
                <div className="mt-6">
                  <p className="sh-eyebrow mb-3">Categorias de produtos</p>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => <Link key={c.id} href={`/catalogo?categoria=${c.slug}`} className="sh-chip">{c.name}</Link>)}
                  </div>
                </div>
              )}
            </div>
          </m.div>,
        ]}
      </AnimatePresence>

      {/* Menu (celular e tablet): painel em tela cheia com links em cascata */}
      <AnimatePresence>
        {menu && [
          <m.div key="m-ov" className="fixed inset-0 z-[90] bg-black/55" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={closeMenu} />,
          <m.aside key="m-panel" role="dialog" aria-modal="true" aria-label="Menu principal"
            className="fixed inset-y-0 left-0 z-[100] flex w-full max-w-md flex-col overflow-y-auto bg-surface px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
            initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.45, ease: EASE }}>
            <div className="flex h-12 items-center justify-between">
              <BrandLogo name={storeName} size={28} className="text-xl" />
              <button type="button" aria-label="Fechar menu" onClick={closeMenu} className="sh-icon-btn -mr-2"><X size={22} /></button>
            </div>
            <nav aria-label="Menu principal" className="mt-8 flex flex-col">
              {links.map((l, i) => (
                <m.div key={l.href} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 + i * 0.05, duration: 0.5, ease: EASE }}>
                  <Link href={l.href} onClick={closeMenu} className="group flex items-center justify-between border-b border-line py-4 text-[2rem]">
                    <span className="sh-display">{l.label}</span>
                    <ArrowRight size={22} className="-translate-x-2 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" />
                  </Link>
                </m.div>
              ))}
              <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 + links.length * 0.05 }}>
                <Link href="/solicitar" onClick={closeMenu} className="sh-btn sh-btn-primary sh-btn-block mt-8">Solicitar orçamento</Link>
                {whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="sh-btn sh-btn-outline sh-btn-block mt-3"><MessageCircle size={18} /> Falar no WhatsApp</a>}
              </m.div>
            </nav>
          </m.aside>,
        ]}
      </AnimatePresence>

      <CartDrawer />
    </>
  );
}
