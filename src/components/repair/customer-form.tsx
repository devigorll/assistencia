"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { NoteFields } from "@/components/admin/note-fields";

export type CustomerInput = { id?: string; name: string; phone: string; email: string | null; document: string | null; notes: string | null };
const lbl = "block text-xs font-medium text-muted";

/** Cadastro/edição de cliente (usa a função do banco, que valida e normaliza o telefone). */
export function CustomerForm({ initial }: { initial?: CustomerInput }) {
  const router = useRouter();
  const [f, setF] = useState({ name: initial?.name ?? "", phone: initial?.phone ?? "", email: initial?.email ?? "", document: initial?.document ?? "", notes: initial?.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg(null);
    const { data, error } = await createClient().rpc("repair_upsert_customer", {
      p_id: initial?.id ?? null, p_name: f.name, p_phone: f.phone, p_email: f.email || null, p_document: f.document || null, p_notes: f.notes || null,
    });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: friendlyError(error) }); return; }
    setMsg({ ok: true, text: "Cliente salvo." });
    if (!initial?.id && typeof data === "string") router.push(`/admin/clientes/${data}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="adm-card space-y-3 p-4 sm:p-5">
      <h2 className="text-base font-bold text-ink">{initial?.id ? "Dados do cliente" : "Novo cliente"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={lbl}>Nome<input required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="adm-input mt-1" /></label>
        <label className={lbl}>Telefone / WhatsApp<input required inputMode="tel" maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className="adm-input mt-1" /></label>
        <label className={lbl}>E-mail <span className="font-normal">(opcional)</span><input type="email" maxLength={254} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className="adm-input mt-1" /></label>
        <label className={lbl}>CPF/CNPJ <span className="font-normal">(opcional)</span><input maxLength={20} value={f.document} onChange={(e) => setF({ ...f, document: e.target.value })} className="adm-input mt-1" /></label>
      </div>
      <NoteFields defs={[{ key: "notes", label: "Observação sobre o cliente", value: f.notes, onChange: (v) => setF((x) => ({ ...x, notes: v })), maxLength: 1000, hint: "Só a equipe vê." }]} />
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{msg.text}</p>}
      <button type="submit" disabled={busy} className="adm-btn adm-btn-primary w-full sm:w-auto"><Save size={16} /> {busy ? "Salvando..." : "Salvar cliente"}</button>
    </form>
  );
}
