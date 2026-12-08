"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Undo2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { formatBRL } from "@/lib/format";
import { fmtDateTime } from "@/lib/dates";
import { parseMoney } from "@/lib/admin/products";
import { PinDialog } from "@/components/admin/pin-dialog";
import type { OsDetail, PaymentMethod } from "@/lib/repair/types";

/** Pagamentos da OS (sinal, parcial ou total). Estorno: gerente/administrador + código de autorização. */
export function OsPayments({ order, methods, role }: { order: OsDetail; methods: PaymentMethod[]; role: string }) {
  const router = useRouter();
  const total = Number(order.total), paid = Number(order.paid_amount), remaining = Math.max(0, total - paid);
  const [method, setMethod] = useState(methods[0]?.id ?? "");
  const [amount, setAmount] = useState(remaining > 0 ? remaining.toFixed(2) : "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refund, setRefund] = useState<{ open: boolean; amount: string; note: string; pin: boolean; err: string | null }>({ open: false, amount: "", note: "", pin: false, err: null });
  const canRefund = (role === "admin" || role === "manager") && paid > 0;
  const cancelled = order.status === "cancelled";

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = parseMoney(amount);
    if (!Number.isFinite(v) || v <= 0) { setError("Informe um valor válido."); return; }
    setBusy(true); setError(null);
    const { error: err } = await createClient().rpc("repair_register_payment", { p_id: order.id, p_method: method, p_amount: v, p_note: note || null });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return; }
    setNote("");
    router.refresh();
  }

  async function doRefund(pin: string) {
    const v = parseMoney(refund.amount);
    setBusy(true); setRefund((r) => ({ ...r, err: null }));
    const { data, error: err } = await createClient().rpc("repair_refund_payment", { p_id: order.id, p_method: method, p_amount: v, p_note: refund.note, p_pin: pin });
    setBusy(false);
    if (err) { setRefund((r) => ({ ...r, pin: false, err: friendlyError(err) })); return; }
    const res = data as { ok: boolean; error?: string } | null;
    if (!res?.ok) { setRefund((r) => ({ ...r, err: res?.error ?? "Não foi possível estornar." })); return; }
    setRefund({ open: false, amount: "", note: "", pin: false, err: null });
    router.refresh();
  }

  return (
    <section className="adm-card space-y-4 p-4 sm:p-5" aria-label="Pagamentos">
      <h2 className="text-base font-bold text-ink">Pagamentos</h2>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {([["Total", total], ["Pago", paid], ["Falta", remaining]] as const).map(([k, v]) => (
          <div key={k} className="min-w-0 rounded-xl bg-surface-2 p-2"><dt className="text-[11px] font-bold uppercase tracking-wide text-muted">{k}</dt><dd className="break-words text-sm font-black text-ink">{formatBRL(v)}</dd></div>
        ))}
      </dl>

      {order.service_order_payments.length > 0 && (
        <ul className="divide-y divide-line text-sm">
          {order.service_order_payments.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0"><p className="font-semibold text-ink">{p.kind === "refund" ? "Estorno" : "Pagamento"} · {p.payment_method_name}</p>
                <p className="text-xs text-muted">{fmtDateTime(p.created_at)}{p.note ? ` · ${p.note}` : ""}</p></div>
              <span className={`shrink-0 font-bold ${p.kind === "refund" ? "text-bad" : "text-ink"}`}>{p.kind === "refund" ? "−" : ""}{formatBRL(Number(p.amount))}</span>
            </li>
          ))}
        </ul>
      )}

      {!cancelled && remaining > 0 && (
        <form onSubmit={pay} className="space-y-2 rounded-xl border border-line p-3">
          <p className="flex items-center gap-1.5 text-sm font-bold text-ink"><Banknote size={15} /> Registrar pagamento</p>
          <div className="grid grid-cols-2 gap-2">
            <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Forma de pagamento" className="adm-input">{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Valor" placeholder="Valor (R$)" className="adm-input" />
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Observação (ex.: sinal)" aria-label="Observação" className="adm-input" />
          {error && <p role="alert" className="rounded-lg bg-bad/15 p-2 text-xs font-semibold text-bad">{error}</p>}
          <button type="submit" disabled={busy || !method} className="adm-btn adm-btn-primary w-full">{busy ? "Registrando..." : "Registrar"}</button>
        </form>
      )}

      {canRefund && (
        <div className="space-y-2">
          {!refund.open ? (
            <button type="button" onClick={() => setRefund({ open: true, amount: paid.toFixed(2), note: "", pin: false, err: null })} className="flex items-center gap-1.5 text-xs font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"><Undo2 size={13} /> Estornar pagamento</button>
          ) : (
            <div className="space-y-2 rounded-xl border border-bad/40 bg-bad/5 p-3">
              <p className="text-sm font-bold text-ink">Estorno</p>
              <input inputMode="decimal" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} aria-label="Valor do estorno" className="adm-input" />
              <input value={refund.note} onChange={(e) => setRefund({ ...refund, note: e.target.value })} maxLength={300} placeholder="Motivo (obrigatório)" aria-label="Motivo do estorno" className="adm-input" />
              {refund.err && !refund.pin && <p role="alert" className="rounded-lg bg-bad/15 p-2 text-xs font-semibold text-bad">{refund.err}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => setRefund({ open: false, amount: "", note: "", pin: false, err: null })} className="adm-btn flex-1">Cancelar</button>
                <button type="button" disabled={refund.note.trim().length < 3 || !Number.isFinite(parseMoney(refund.amount))} onClick={() => setRefund({ ...refund, pin: true, err: null })} className="adm-btn adm-btn-danger flex-1">Continuar</button>
              </div>
            </div>
          )}
        </div>
      )}

      {refund.pin && <PinDialog title="Autorizar estorno" description={`Estorno de ${formatBRL(parseMoney(refund.amount) || 0)} na ${order.code}. Informe o código de autorização.`}
        error={refund.err} loading={busy} onCancel={() => setRefund({ ...refund, pin: false })} onSubmit={(pin) => void doRefund(pin)} />}
    </section>
  );
}
