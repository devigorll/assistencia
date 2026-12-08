import type { Metadata } from "next";
import { getStore } from "@/lib/catalog";
import { normalizeWhatsApp } from "@/lib/whatsapp";
import { RequestForm } from "@/components/shop/request-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Solicitar orçamento" };

export default async function RequestPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [store, sp] = await Promise.all([getStore(), searchParams]);
  const service = (sp.servico ?? "").slice(0, 80);
  return (
    <div className="sh-wrap max-w-2xl pb-6 pt-10 sm:pt-14">
      <p className="sh-eyebrow mb-2">Sem compromisso</p>
      <h1 className="sh-display text-4xl sm:text-5xl">Solicitar orçamento</h1>
      <p className="mt-3 text-muted">Conte o que aconteceu com o aparelho. Nossa equipe entra em contato para combinar a entrega e enviar o orçamento para a sua aprovação.</p>
      <div className="mt-8"><RequestForm storeId={store.store_id} storeName={store.name} whatsapp={normalizeWhatsApp(store.whatsapp)} defaultProblem={service} /></div>
    </div>
  );
}
