import Link from "next/link";
import { Clock, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { getStore } from "@/lib/catalog";
import { getPublicServices, fmtMinutes } from "@/lib/repair/public";
import { formatBRL } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serviços", description: "Serviços e preços da assistência técnica." };

export default async function ServicesPage() {
  const store = await getStore();
  const services = await getPublicServices(store.store_id);
  return (
    <div className="sh-wrap pb-6 pt-10 sm:pt-14">
      <p className="sh-eyebrow mb-2">Preços de referência</p>
      <h1 className="sh-display text-4xl sm:text-6xl">Serviços</h1>
      <p className="mt-3 max-w-2xl text-muted">Os valores abaixo são o ponto de partida. O orçamento final depende do diagnóstico do aparelho e é enviado para a sua aprovação antes de qualquer conserto.</p>
      {services.length === 0 ? (
        <p className="mt-10 rounded-2xl border border-dashed border-line p-10 text-center text-muted">Em breve publicaremos os serviços. Enquanto isso, <Link href="/solicitar" className="sh-link font-semibold text-ink">solicite um orçamento</Link>.</p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {services.map((s) => (
            <li key={s.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
              <div><h2 className="text-xl font-bold">{s.name}</h2>{s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  {fmtMinutes(s.estimated_minutes) && <span className="inline-flex items-center gap-1"><Clock size={13} /> {fmtMinutes(s.estimated_minutes)}</span>}
                  {s.warranty_days > 0 && <span className="inline-flex items-center gap-1"><ShieldCheck size={13} /> {s.warranty_days} dias de garantia</span>}</p></div>
              <div className="flex items-end justify-between gap-3"><div><p className="text-xs text-muted">a partir de</p><p className="text-2xl font-black">{formatBRL(Number(s.price))}</p></div>
                <Link href={`/solicitar?servico=${encodeURIComponent(s.name)}`} className="sh-btn sh-btn-primary !min-h-10">Solicitar</Link></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
