"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { formatBRL } from "@/lib/format";
import { parseMoney } from "@/lib/admin/products";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import type { ServiceCatalogItem } from "@/lib/repair/types";

type Draft = { id: string | null; name: string; description: string; price: string; minutes: string; warranty: string; active: boolean };
const blank = (): Draft => ({ id: null, name: "", description: "", price: "", minutes: "", warranty: "90", active: true });
const lbl = "block text-xs font-medium text-muted";

/** Catálogo de serviços. A gravação é direta na tabela, protegida por RLS (só administrador/gerente da própria empresa). */
export function ServiceCatalogManager({ items, storeId }: { items: ServiceCatalogItem[]; storeId: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<ServiceCatalogItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edit = (i: ServiceCatalogItem) => setDraft({ id: i.id, name: i.name, description: i.description ?? "", price: Number(i.price).toFixed(2), minutes: i.estimated_minutes ? String(i.estimated_minutes) : "", warranty: String(i.warranty_days), active: i.is_active });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    const price = parseMoney(draft.price);
    if (draft.name.trim().length < 2) { setError("Informe o nome do serviço."); return; }
    if (!Number.isFinite(price) || price < 0) { setError("Informe um preço válido."); return; }
    const minutes = draft.minutes.trim() ? Number(draft.minutes) : null;
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 20160)) { setError("Tempo estimado inválido (em minutos)."); return; }
    setBusy(true); setError(null);
    const row = { name: draft.name.trim(), description: draft.description.trim() || null, price, estimated_minutes: minutes, warranty_days: Number(draft.warranty) || 0, is_active: draft.active };
    const supabase = createClient();
    const res = draft.id
      ? await supabase.from("service_catalog").update(row).eq("id", draft.id).select("id")
      : await supabase.from("service_catalog").insert({ ...row, store_id: storeId, position: items.length }).select("id");
    setBusy(false);
    if (res.error) { setError(res.error.code === "23505" ? "Já existe um serviço com este nome." : friendlyError(res.error)); return; }
    if (!res.data || res.data.length === 0) { setError("Não foi possível salvar (sem permissão)."); return; }
    setDraft(null);
    router.refresh();
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    const { error: err } = await createClient().from("service_catalog").delete().eq("id", removing.id);
    setBusy(false); setRemoving(null);
    if (err) { setError(friendlyError(err)); return; }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => { setDraft(blank()); setError(null); }} className="adm-btn adm-btn-primary"><Plus size={16} /> Novo serviço</button>

      {draft && (
        <form onSubmit={save} className="adm-card space-y-3 p-4 sm:p-5">
          <h3 className="text-base font-bold text-ink">{draft.id ? "Editar serviço" : "Novo serviço"}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={`${lbl} sm:col-span-2`}>Nome<input required minLength={2} maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Ex.: Troca de tela" className="adm-input mt-1" /></label>
            <label className={`${lbl} sm:col-span-2`}>Descrição <span className="font-normal">(aparece no site)</span><input maxLength={300} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className="adm-input mt-1" /></label>
            <label className={lbl}>Preço (R$)<input required inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} className="adm-input mt-1" /></label>
            <label className={lbl}>Tempo estimado (minutos)<input inputMode="numeric" value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: e.target.value })} className="adm-input mt-1" /></label>
            <label className={lbl}>Garantia (dias)<input type="number" min={0} max={3650} value={draft.warranty} onChange={(e) => setDraft({ ...draft, warranty: e.target.value })} className="adm-input mt-1" /></label>
            <label className="flex items-end gap-2 pb-2 text-sm font-medium text-ink"><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="size-5 accent-[var(--accent)]" /> Visível no site</label>
          </div>
          {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="adm-btn adm-btn-primary"><Save size={16} /> {busy ? "Salvando..." : "Salvar"}</button>
            <button type="button" onClick={() => setDraft(null)} disabled={busy} className="adm-btn">Cancelar</button>
          </div>
        </form>
      )}
      {!draft && error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">Nenhum serviço cadastrado ainda.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((i) => (
            <li key={i.id} className={`adm-card space-y-2 p-4 ${i.is_active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-bold text-ink">{i.name}</p>{i.description && <p className="line-clamp-2 text-sm text-muted">{i.description}</p>}</div>
                <p className="shrink-0 text-lg font-black text-ink">{formatBRL(Number(i.price))}</p>
              </div>
              <p className="text-xs text-muted">{[i.estimated_minutes && `~${i.estimated_minutes} min`, `${i.warranty_days} dias de garantia`, !i.is_active && "oculto no site"].filter(Boolean).join(" · ")}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => { edit(i); setError(null); }} className="adm-btn min-h-10 flex-1">Editar</button>
                <button type="button" onClick={() => setRemoving(i)} aria-label={`Excluir ${i.name}`} className="adm-btn adm-btn-danger size-10 min-h-0 p-0"><Trash2 size={15} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {removing && <ConfirmDialog title="Excluir serviço?" confirmLabel="Excluir" danger loading={busy} description={`“${removing.name}” deixa de aparecer no site e nos orçamentos novos. Ordens de serviço antigas não são afetadas.`} onConfirm={() => void remove()} onCancel={() => setRemoving(null)} />}
    </div>
  );
}
