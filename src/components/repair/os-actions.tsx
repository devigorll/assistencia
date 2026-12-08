"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Copy, MessageCircle, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { formatBRL } from "@/lib/format";
import { fmtDateTime } from "@/lib/dates";
import { normalizeWhatsApp } from "@/lib/whatsapp";
import { whatsappHref } from "@/lib/security/urls";
import { STATUS_LABEL, STATUS_CUSTOMER_TEXT, needsApproval, nextStatuses, type ServiceStatus } from "@/lib/repair/status";
import type { OsDetail } from "@/lib/repair/types";

const VIA = { balcao: "No balcão", whatsapp: "Por WhatsApp", telefone: "Por telefone" } as const;
const VIA_TEXT: Record<string, string> = { balcao: "no balcão", whatsapp: "por WhatsApp", telefone: "por telefone", site: "pelo site" };

/** Andamento da OS: aprovação do orçamento, mudança de status e compartilhamento do link de acompanhamento. */
export function OsActions({ order, role }: { order: OsDetail; role: string }) {
  const router = useRouter();
  const [target, setTarget] = useState<ServiceStatus | null>(null);
  const [message, setMessage] = useState("");
  const [showMsg, setShowMsg] = useState(false);
  const [visible, setVisible] = useState(true);
  const [via, setVia] = useState<keyof typeof VIA>("balcao");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);

  const office = role !== "technician";
  const next = nextStatuses(order.status, role);
  const approved = order.budget_approved_at !== null;
  const remaining = Number(order.total) - Number(order.paid_amount);
  const trackUrl = origin ? `${origin}/acompanhar/${order.tracking_token}` : "";
  const waNumber = normalizeWhatsApp(order.customers?.phone);
  const waText = `Olá, ${order.customers?.name ?? ""}! Acompanhe a sua ordem de serviço ${order.code} por aqui: ${trackUrl}`;
  const waLink = waNumber && trackUrl ? `${whatsappHref(waNumber)}?text=${encodeURIComponent(waText)}` : null;

  function blocked(to: ServiceStatus): string | null {
    if (needsApproval(order.status, to) && !approved && Number(order.total) > 0) return "Registre antes a aprovação do orçamento.";
    if (to === "delivered" && order.status === "completed" && remaining > 0.004) return `Falta receber ${formatBRL(remaining)}. Registre o pagamento antes de entregar.`;
    return null;
  }

  async function approve() {
    if (busy) return;
    setBusy(true); setError(null);
    const { error: err } = await createClient().rpc("repair_approve_budget", { p_id: order.id, p_via: via });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return; }
    router.refresh();
  }

  async function confirm() {
    if (!target || busy) return;
    if (target === "cancelled" && message.trim().length < 3) { setError("Informe o motivo do cancelamento."); return; }
    setBusy(true); setError(null);
    const { error: err } = await createClient().rpc("repair_transition_service_order", { p_id: order.id, p_to: target, p_message: message.trim() || null, p_visible: visible });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return; }
    setTarget(null); setMessage("");
    router.refresh();
  }

  async function copy() {
    if (!trackUrl) return;
    try { await navigator.clipboard.writeText(trackUrl); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* navegador sem permissão: o link continua visível */ }
  }

  return (
    <section className="adm-card space-y-4 p-4 sm:p-5" aria-label="Andamento">
      <h2 className="text-base font-bold text-ink">Andamento</h2>
      <p className="text-sm text-muted">{STATUS_CUSTOMER_TEXT[order.status]}</p>

      {order.status === "awaiting_approval" && (
        approved ? (
          <p className="flex items-start gap-2 rounded-xl bg-good/15 p-3 text-sm font-semibold text-good"><CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            Orçamento de {formatBRL(Number(order.approved_total ?? order.total))} aprovado {VIA_TEXT[order.budget_approved_via ?? ""] ?? ""} em {fmtDateTime(order.budget_approved_at!)}.</p>
        ) : office ? (
          <div className="space-y-2 rounded-xl border border-line p-3">
            <p className="text-sm font-bold text-ink">O cliente aprovou o orçamento?</p>
            <div className="flex gap-2">
              <select value={via} onChange={(e) => setVia(e.target.value as keyof typeof VIA)} aria-label="Como o cliente aprovou" className="adm-input min-w-0 flex-1">
                {Object.entries(VIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button type="button" onClick={() => void approve()} disabled={busy} className="adm-btn adm-btn-primary shrink-0">Registrar aprovação</button>
            </div>
            <p className="text-xs text-muted">O cliente também pode aprovar pelo link de acompanhamento.</p>
          </div>
        ) : null
      )}

      {next.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Mover para</p>
          <div className="grid gap-2">
            {next.map((s) => {
              const why = blocked(s);
              return (
                <div key={s}>
                  <button type="button" disabled={!!why} onClick={() => { setTarget(s); setError(null); setMessage(""); setShowMsg(false); setVisible(s !== "cancelled"); }}
                    className={`adm-btn w-full justify-between ${s === "cancelled" ? "adm-btn-danger" : s === "completed" || s === "delivered" ? "adm-btn-primary" : ""}`}>{STATUS_LABEL[s]}<span aria-hidden="true">→</span></button>
                  {why && <p className="mt-1 text-xs text-muted">{why}</p>}
                </div>
              );
            })}
          </div>
        </div>
      ) : <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">Esta ordem de serviço está encerrada.</p>}

      {error && !target && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}

      {/* Link de acompanhamento */}
      <div className="space-y-2 border-t border-line pt-3">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Acompanhamento do cliente</p>
        <p className="break-all rounded-lg bg-surface-2 p-2 text-xs text-ink">{trackUrl || "Carregando link..."}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copy()} disabled={!trackUrl} className="adm-btn min-h-10"><Copy size={15} /> {copied ? "Copiado!" : "Copiar link"}</button>
          {waLink && <a href={waLink} target="_blank" rel="noopener noreferrer" className="adm-btn min-h-10"><MessageCircle size={15} /> Enviar por WhatsApp</a>}
        </div>
      </div>

      {target && (
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => { if (!busy) setTarget(null); }}>
          <div role="dialog" aria-modal="true" aria-label="Mudar status" onClick={(e) => e.stopPropagation()} className="adm-card adm-sheet max-w-md space-y-4 p-5">
            <div>
              <h3 className="text-lg font-bold text-ink">Mover para “{STATUS_LABEL[target]}”?</h3>
              {target === "completed" && <p className="mt-1 text-sm text-muted">As peças do estoque usadas nesta OS serão baixadas agora.</p>}
              {order.status === "completed" && target === "in_repair" && <p className="mt-1 text-sm text-muted">As peças baixadas voltam ao estoque (retrabalho).</p>}
            </div>
            {target === "cancelled" || showMsg ? (
              <label className="block text-xs font-medium text-muted">{target === "cancelled" ? "Motivo do cancelamento (obrigatório)" : "Mensagem para o cliente"}
                <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={2} className="adm-input mt-1 !h-auto"
                  placeholder={target === "cancelled" ? "Ex.: cliente desistiu do reparo" : "Ex.: peça chegou, reparo começa hoje"} />
              </label>
            ) : (
              <button type="button" className="adm-add-field" onClick={() => setShowMsg(true)}><Plus size={14} /> Mensagem para o cliente</button>
            )}
            {target !== "cancelled" && (
              <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="size-5 accent-[var(--accent)]" /> Mostrar no acompanhamento do cliente</label>
            )}
            {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}
            <div className="adm-sheet-actions flex gap-3">
              <button type="button" onClick={() => setTarget(null)} disabled={busy} className="adm-btn flex-1">Voltar</button>
              <button type="button" onClick={() => void confirm()} disabled={busy} className={`adm-btn flex-1 ${target === "cancelled" ? "adm-btn-danger" : "adm-btn-primary"}`}>{busy ? "Salvando..." : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
