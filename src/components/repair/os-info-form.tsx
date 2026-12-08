"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { parseMoney } from "@/lib/admin/products";
import type { OsDetail, TeamMember } from "@/lib/repair/types";

const lbl = "block text-xs font-medium text-muted";

/** Diagnóstico e dados da OS. Técnico edita só diagnóstico/defeito/serviço/observações; desconto é de gerente/administrador. */
export function OsInfoForm({ order, team, role }: { order: OsDetail; team: TeamMember[]; role: string }) {
  const router = useRouter();
  const closed = order.status === "delivered" || order.status === "cancelled";
  const tech = role === "technician";
  const canDiscount = role === "admin" || role === "manager";
  const [f, setF] = useState({
    problem: order.reported_problem, defect: order.defect_description ?? "", diagnosis: order.diagnosis ?? "", service: order.service_description ?? "",
    notes: order.notes ?? "", est: order.estimated_completion_at ?? "", tech: order.technician_id ?? "", warranty: String(order.warranty_days),
    discount: Number(order.discount) > 0 ? Number(order.discount).toFixed(2) : "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || closed) return;
    setBusy(true); setMsg(null);
    const data: Record<string, unknown> = { defect_description: f.defect, diagnosis: f.diagnosis, service_description: f.service, notes: f.notes };
    if (!tech) {
      Object.assign(data, { reported_problem: f.problem, estimated_completion_at: f.est || null, technician_id: f.tech || null, warranty_days: Number(f.warranty) || 0 });
      if (canDiscount) data.discount = f.discount.trim() ? parseMoney(f.discount) : 0;
    }
    const { error } = await createClient().rpc("repair_update_service_order", { p_id: order.id, p_data: data });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: friendlyError(error) }); return; }
    setMsg({ ok: true, text: "Dados salvos." });
    router.refresh();
  }

  const ro = closed;
  return (
    <form onSubmit={save} className="adm-card space-y-4 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">Atendimento e diagnóstico</h2>
        {closed && <span className="adm-badge bg-surface-2 text-muted">OS encerrada</span>}
      </div>
      <label className={lbl}>Problema relatado pelo cliente
        <textarea value={f.problem} onChange={(e) => setF({ ...f, problem: e.target.value })} readOnly={ro || tech} maxLength={500} rows={2} className="adm-input mt-1 !h-auto" />
      </label>
      <label className={lbl}>Descrição detalhada do defeito
        <textarea value={f.defect} onChange={(e) => setF({ ...f, defect: e.target.value })} readOnly={ro} maxLength={2000} rows={2} className="adm-input mt-1 !h-auto" />
      </label>
      <label className={lbl}>Diagnóstico técnico
        <textarea value={f.diagnosis} onChange={(e) => setF({ ...f, diagnosis: e.target.value })} readOnly={ro} maxLength={2000} rows={3} className="adm-input mt-1 !h-auto" />
      </label>
      <label className={lbl}>Serviço que será realizado
        <textarea value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} readOnly={ro} maxLength={2000} rows={2} className="adm-input mt-1 !h-auto" />
      </label>
      <label className={lbl}>Observações internas
        <textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} readOnly={ro} maxLength={2000} rows={2} className="adm-input mt-1 !h-auto" />
      </label>
      {!tech && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={lbl}>Previsão<input type="date" value={f.est} onChange={(e) => setF({ ...f, est: e.target.value })} disabled={ro} className="adm-input mt-1" /></label>
          <label className={lbl}>Técnico
            <select value={f.tech} onChange={(e) => setF({ ...f, tech: e.target.value })} disabled={ro} className="adm-input mt-1">
              <option value="">A definir</option>{team.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </label>
          <label className={lbl}>Garantia (dias)<input type="number" min={0} max={3650} value={f.warranty} onChange={(e) => setF({ ...f, warranty: e.target.value })} disabled={ro} className="adm-input mt-1" /></label>
          {canDiscount && <label className={lbl}>Desconto (R$)<input inputMode="decimal" value={f.discount} onChange={(e) => setF({ ...f, discount: e.target.value })} disabled={ro} placeholder="0,00" className="adm-input mt-1" /></label>}
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`flex items-center gap-2 rounded-xl p-3 text-sm font-semibold ${msg.ok ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{msg.ok && <Check size={16} />}{msg.text}</p>}
      {!ro && <button type="submit" disabled={busy} className="adm-btn adm-btn-primary"><Save size={16} /> {busy ? "Salvando..." : "Salvar dados"}</button>}
    </form>
  );
}
