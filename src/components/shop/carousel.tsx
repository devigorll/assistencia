"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Faixa horizontal com rolagem por toque (snap) e setas no computador. */
export function Carousel({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const go = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: "smooth" });
  const arrow = "sh-icon-btn border border-line bg-surface disabled:opacity-30";

  return (
    <div className="relative">
      <div className="mb-4 hidden justify-end gap-2 lg:flex">
        <button type="button" aria-label="Anterior" disabled={edge.start} onClick={() => go(-1)} className={arrow}><ChevronLeft size={20} /></button>
        <button type="button" aria-label="Próximo" disabled={edge.end} onClick={() => go(1)} className={arrow}><ChevronRight size={20} /></button>
      </div>
      <div ref={ref} onScroll={measure} role="region" aria-label={label} tabIndex={0}
        className="sh-hide-scroll -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 sm:-mx-0 sm:gap-4 sm:px-0 sm:scroll-px-0">
        {children}
      </div>
    </div>
  );
}
