"use client";

import { ArrowUp } from "lucide-react";

export function BackToTop() {
  return (
    <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="sh-link inline-flex items-center gap-1.5 font-semibold hover:text-ink">
      Voltar ao topo <ArrowUp size={14} />
    </button>
  );
}
