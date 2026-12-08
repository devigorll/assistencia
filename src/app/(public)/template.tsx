"use client";

import { m } from "framer-motion";

/** Transição entre páginas: só opacidade (sem transform, para não afetar elementos fixos/sticky). */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, ease: "easeOut" }}>
      {children}
    </m.div>
  );
}
