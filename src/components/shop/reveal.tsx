"use client";

import { m } from "framer-motion";
import type { ReactNode } from "react";

/** Entrada suave ao rolar a página (uma vez só). Respeita "reduzir movimento" via MotionConfig. */
export function Reveal({ children, delay = 0, y = 24, className }: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  return (
    <m.div className={className}
      initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </m.div>
  );
}
