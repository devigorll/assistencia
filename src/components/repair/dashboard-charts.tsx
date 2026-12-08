"use client";

import type { CSSProperties } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/lib/format";

type Rev = { day: string; services: number; products: number };
type Flow = { day: string; opened: number; completed: number };

const tick = { fill: "var(--muted)", fontSize: 11 };
const contentStyle: CSSProperties = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--ink)", fontSize: 12 };
const labelStyle: CSSProperties = { color: "var(--ink)", fontWeight: 700 };
const itemStyle: CSSProperties = { color: "var(--ink)" };
const short = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",")} mil` : String(Math.round(n)));

/** Faturamento por dia, empilhado: serviços (OS) + produtos (vendas). */
export function RevenueStackChart({ data }: { data: Rev[] }) {
  return (
    <div className="h-64 w-full sm:h-72" role="img" aria-label="Faturamento por dia: serviços e produtos">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tickFormatter={short} tick={tick} tickLine={false} axisLine={{ stroke: "var(--line)" }} minTickGap={28} />
          <YAxis tickFormatter={compact} tick={tick} tickLine={false} axisLine={false} width={44} />
          <Tooltip contentStyle={contentStyle} labelStyle={labelStyle} itemStyle={itemStyle} cursor={{ fill: "var(--surface-2)" }}
            labelFormatter={(l) => short(String(l))} formatter={(v, n) => [formatBRL(Number(v)), String(n)]} />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} />
          <Bar dataKey="services" name="Serviços" stackId="a" fill="var(--c1)" />
          <Bar dataKey="products" name="Produtos" stackId="a" fill="var(--c2)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ordens abertas × concluídas por dia. */
export function OsFlowChart({ data }: { data: Flow[] }) {
  return (
    <div className="h-64 w-full sm:h-72" role="img" aria-label="Ordens de serviço abertas e concluídas por dia">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tickFormatter={short} tick={tick} tickLine={false} axisLine={{ stroke: "var(--line)" }} minTickGap={28} />
          <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={32} />
          <Tooltip contentStyle={contentStyle} labelStyle={labelStyle} itemStyle={itemStyle} cursor={{ fill: "var(--surface-2)" }} labelFormatter={(l) => short(String(l))} />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} />
          <Bar dataKey="opened" name="Abertas" fill="var(--c4)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="completed" name="Concluídas" fill="var(--c3)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
