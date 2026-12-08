import { notFound } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/require-staff";
import { formatBRL } from "@/lib/format";
import { fmtDateTime, fmtDay } from "@/lib/dates";
import { getServiceOrder } from "@/lib/repair/data";
import { STATUS_LABEL } from "@/lib/repair/status";
import { ITEM_KIND_LABEL } from "@/lib/repair/types";
import { PrintButton } from "@/components/repair/print-button";

export const dynamic = "force-dynamic";

const TERMS = [
  "A garantia cobre somente o serviço executado e as peças substituídas, pelo prazo indicado neste comprovante, contado da entrega.",
  "A garantia não cobre danos por queda, líquidos, oxidação, mau uso, violação do lacre ou intervenção de terceiros.",
  "Aparelhos não retirados em até 90 dias após o aviso de conclusão podem ser descartados ou vendidos para cobrir custos.",
  "O cliente declara que as informações acima conferem com o estado em que o aparelho foi entregue.",
];

export default async function PrintServiceOrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { order } = await getServiceOrder(supabase, id);
  if (!order) notFound();
  const { data: store } = await supabase.from("store_settings").select("name, phone, whatsapp, address").maybeSingle();

  return (
    <article className="mx-auto max-w-3xl space-y-5 rounded-2xl bg-white p-6 text-black shadow print:max-w-none print:rounded-none print:p-0 print:shadow-none">
      <div className="flex items-start justify-between gap-4 border-b border-black/20 pb-4">
        <div className="flex items-start gap-3">
          <span className="[--nt-tile:#0b1a3a] [--spark:#8fb0ff]"><BrandMark size={44} /></span>
          <div>
          <h1 className="text-2xl font-black">{store?.name ?? "Assistência técnica"}</h1>
          <p className="text-sm text-black/70">{[store?.address, store?.phone ?? store?.whatsapp].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-3xl font-black">{order.code}</p>
          <p className="text-sm text-black/70">Aberta em {fmtDateTime(order.opened_at)}</p>
          <p className="text-sm font-semibold">{STATUS_LABEL[order.status]}</p>
        </div>
      </div>

      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div><p className="text-xs font-bold uppercase text-black/60">Cliente</p><p className="font-bold">{order.customers?.name}</p><p>{order.customers?.phone}</p></div>
        <div><p className="text-xs font-bold uppercase text-black/60">Aparelho</p><p className="font-bold">{order.devices?.brand} {order.devices?.model}</p>
          {order.devices?.color && <p>Cor: {order.devices.color}</p>}{order.devices?.imei && <p>IMEI/série: {order.devices.imei}</p>}{order.devices?.accessories && <p>Acessórios: {order.devices.accessories}</p>}</div>
      </div>

      <div className="space-y-2 text-sm">
        <p><span className="font-bold">Problema relatado:</span> {order.reported_problem}</p>
        {order.defect_description && <p><span className="font-bold">Defeito:</span> {order.defect_description}</p>}
        {order.diagnosis && <p><span className="font-bold">Diagnóstico:</span> {order.diagnosis}</p>}
        {order.service_description && <p><span className="font-bold">Serviço:</span> {order.service_description}</p>}
        {order.estimated_completion_at && <p><span className="font-bold">Previsão de conclusão:</span> {fmtDay(order.estimated_completion_at)}</p>}
      </div>

      {order.service_order_items.length > 0 && (
        <table className="w-full border-collapse text-sm">
          <thead><tr className="border-b border-black/30 text-left"><th className="py-1">Item</th><th>Tipo</th><th className="text-center">Qtd.</th><th className="text-right">Unit.</th><th className="text-right">Subtotal</th></tr></thead>
          <tbody>
            {order.service_order_items.map((i) => (
              <tr key={i.id} className="border-b border-black/10"><td className="py-1">{i.description}</td><td>{ITEM_KIND_LABEL[i.kind]}</td><td className="text-center">{i.quantity}</td>
                <td className="text-right">{formatBRL(Number(i.unit_price))}</td><td className="text-right">{formatBRL(i.quantity * Number(i.unit_price))}</td></tr>
            ))}
          </tbody>
          <tfoot className="text-right">
            {Number(order.discount) > 0 && <tr><td colSpan={4} className="pt-2">Desconto</td><td className="pt-2">− {formatBRL(Number(order.discount))}</td></tr>}
            <tr className="font-black"><td colSpan={4} className="pt-1">Total</td><td className="pt-1">{formatBRL(Number(order.total))}</td></tr>
            <tr><td colSpan={4}>Pago</td><td>{formatBRL(Number(order.paid_amount))}</td></tr>
          </tfoot>
        </table>
      )}

      <p className="text-sm"><span className="font-bold">Garantia:</span> {order.warranty_days} dias{order.warranty_until ? ` (até ${fmtDay(order.warranty_until)})` : " após a entrega"}.</p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-black/70">{TERMS.map((t) => <li key={t}>{t}</li>)}</ul>

      <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs text-black/70">
        <div className="border-t border-black/40 pt-1">Assinatura do cliente</div>
        <div className="border-t border-black/40 pt-1">Assistência técnica</div>
      </div>
      <div className="flex justify-end"><PrintButton /></div>
    </article>
  );
}
