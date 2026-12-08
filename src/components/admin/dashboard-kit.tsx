import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { MetricValue } from "@/components/admin/metric-value";

export const TONES = {
  accent: "bg-accent/15 text-accent",
  good: "bg-good/15 text-good",
  warn: "bg-warn/15 text-warn",
  bad: "bg-bad/15 text-bad",
} as const;

/** Variação em relação ao período anterior. */
export function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev === 0 && cur === 0) return <span>—</span>;
  if (prev === 0) return <span className="rounded-full bg-accent/15 px-2 py-0.5 font-semibold text-accent">novo</span>;
  const pct = ((cur - prev) / prev) * 100;
  const up = pct >= 0;
  return (
    <span className={`rounded-full px-2 py-0.5 font-semibold ${up ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`} title="Variação em relação ao período anterior">
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1).replace(".", ",")}%
    </span>
  );
}

export function Kpi({ label, value, sub, icon: Icon, tone = "accent", href, delta }: {
  label: string; value: string; sub?: string; icon: LucideIcon; tone?: keyof typeof TONES; href?: string; delta?: React.ReactNode;
}) {
  const body = (
    <div className="adm-card adm-fit-box flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="adm-kpi-label min-w-0 font-bold uppercase tracking-wide text-muted">{label}</span>
        <span className={`adm-kpi-icon grid size-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}><Icon size={18} /></span>
      </div>
      <MetricValue text={value} className="text-ink [--fit-max:1.5rem] sm:[--fit-max:1.875rem]" />
      <div className="mt-auto flex min-h-6 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted">
        <span>{sub}</span>{delta}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block transition active:scale-[0.98]">{body}</Link> : body;
}

export function Panel({ title, hint, children, className = "" }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`adm-card adm-fit-box p-4 sm:p-5 ${className}`}>
      <div className="mb-4">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
