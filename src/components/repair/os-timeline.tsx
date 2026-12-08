"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CircleDot, Eye, FilePlus2, ListChecks, Receipt, StickyNote, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { fmtDateTime } from "@/lib/dates";
import { STATUS_LABEL } from "@/lib/repair/status";
import type { OsDetail, OsEvent } from "@/lib/repair/types";

const ICON = { created: FilePlus2, status: CircleDot, note: StickyNote, budget: Receipt, payment: Banknote, item: ListChecks } as const;

function text(e: OsEvent) {
  if (e.type === "status" && e.to_status) return `${e.from_status ? `${STATUS_LABEL[e.from_status]} → ` : ""}${STATUS_LABEL[e.to_status]}${e.message ? `: ${e.message}` : ""}`;
  return e.message ?? "";
}

/** Linha do tempo da OS (mais recente primeiro) e anotações. */
export function OsTimeline({ order, names }: { order: OsDetail; names: Record<string, string> }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [writing, setWriting] = useState(false);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const events = [...order.service_order_events].reverse();

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !msg.trim()) return;
    setBusy(true); setError(null);
    const { error: err } = await createClient().rpc("repair_add_note", { p_id: order.id, p_message: msg.trim(), p_visible: visible });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return; }
    setMsg(""); setVisible(false); setWriting(false);
    router.refresh();
  }

  return (
    <section className="adm-card space-y-4 p-4 sm:p-5" aria-label="Linha do tempo">
      <h2 className="text-base font-bold text-ink">Linha do tempo</h2>
      {!writing ? (
        <button type="button" className="adm-add-field" onClick={() => setWriting(true)}><Plus size={14} /> Adicionar anotação</button>
      ) : (
      <form onSubmit={add} className="space-y-2">
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={1000} rows={2} placeholder="Escreva uma anotação..." aria-label="Anotação" className="adm-input !h-auto" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="size-4 accent-[var(--accent)]" /> Mostrar ao cliente</label>
          <span className="flex gap-2">
            <button type="button" onClick={() => { setWriting(false); setMsg(""); }} className="adm-btn min-h-10">Cancelar</button>
            <button type="submit" disabled={busy || !msg.trim()} className="adm-btn adm-btn-primary min-h-10">{busy ? "Salvando..." : "Adicionar"}</button>
          </span>
        </div>
        {error && <p role="alert" className="rounded-lg bg-bad/15 p-2 text-xs font-semibold text-bad">{error}</p>}
      </form>
      )}
      <ol className="space-y-3">
        {events.map((e) => {
          const Icon = ICON[e.type];
          return (
            <li key={e.id} className="flex gap-3">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-muted"><Icon size={14} /></span>
              <div className="min-w-0">
                <p className="break-words text-sm text-ink">{text(e)}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">{fmtDateTime(e.created_at)}{e.created_by ? ` · ${names[e.created_by] ?? "equipe"}` : " · cliente/site"}
                  {e.visible_to_customer && <span className="inline-flex items-center gap-1 text-accent"><Eye size={11} /> visível ao cliente</span>}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
