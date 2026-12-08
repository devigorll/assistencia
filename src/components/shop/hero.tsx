"use client";

import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkle } from "lucide-react";
import { m } from "framer-motion";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Abertura do site da assistência: promessa clara, dois caminhos (orçamento e acompanhamento) e arte de aparelho. */
export function Hero({ headline, description, warrantyDays }: { headline: string; description: string | null; warrantyDays: number | null }) {
  return (
    <section className="sh-dark relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full opacity-40 blur-3xl" style={{ background: "radial-gradient(circle, #1b3fa0 0%, transparent 70%)" }} />
      <div className="sh-wrap relative grid min-h-[min(40rem,calc(100dvh-6rem))] items-center gap-10 py-14 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-7">
          <m.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="mb-5 inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-muted">
            <Sparkle size={14} className="text-[var(--spark)]" /> Orçamento antes do conserto · acompanhamento online
          </m.p>
          <m.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.05 }} className="sh-display text-[clamp(2.5rem,7vw,5.25rem)]">{headline}</m.h1>
          {description && <m.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.6 }} className="mt-5 max-w-xl text-lg text-muted">{description}</m.p>}
          <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.6 }} className="mt-8 flex flex-wrap gap-3">
            <Link href="/solicitar" className="sh-btn sh-btn-primary group">Solicitar orçamento <ArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-1" /></Link>
            <Link href="/acompanhar" className="sh-btn sh-btn-outline">Acompanhar minha OS</Link>
          </m.div>
          {warrantyDays ? (
            <m.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-6 flex items-center gap-2 text-sm text-muted"><ShieldCheck size={16} className="text-accent" /> Até {warrantyDays} dias de garantia nos serviços</m.p>
          ) : null}
        </div>

        <m.div initial={{ opacity: 0, scale: 0.94, rotate: -2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.9, delay: 0.25, ease: EASE }} className="hidden lg:col-span-5 lg:block" aria-hidden="true">
          <svg viewBox="0 0 320 420" className="mx-auto w-full max-w-sm drop-shadow-2xl">
            <rect x="60" y="10" width="200" height="400" rx="34" fill="#0e1c42" stroke="#24356a" strokeWidth="3" />
            <rect x="74" y="26" width="172" height="368" rx="24" fill="#071330" />
            <rect x="130" y="34" width="60" height="10" rx="5" fill="#0e1c42" />
            {/* símbolo NovaTech na tela do aparelho */}
            <g transform="translate(112 112) scale(2)">
              <rect width="48" height="48" rx="12" fill="#1b3fa0" />
              <path d="M12 36V12h5.6l8.4 15.4V12h5v24h-5.5L17 20.6V36z" fill="#ffffff" />
              <path d="M37.5 5.5c.6 3.6 1.7 4.7 5.5 5.5-3.8.8-4.9 1.9-5.5 5.5-.6-3.6-1.7-4.7-5.5-5.5 3.8-.8 4.9-1.9 5.5-5.5z" fill="#8fb0ff" />
            </g>
            <rect x="96" y="318" width="128" height="10" rx="5" fill="#24356a" />
            <rect x="96" y="318" width="86" height="10" rx="5" fill="#3d66d6" />
            <rect x="110" y="340" width="100" height="8" rx="4" fill="#0e1c42" />
          </svg>
        </m.div>
      </div>
    </section>
  );
}
