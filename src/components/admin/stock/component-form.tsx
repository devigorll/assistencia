"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { parseCost, type CategoryOpt } from "@/lib/admin/stock";
import { NoteFields } from "@/components/admin/note-fields";

export type ComponentDraft = {
  name: string; category_id: string; sku: string; low_stock_threshold: string; initial_stock: string;
  compatibility: string; supplier: string; cost_price: string; notes: string; archived: boolean;
};

const lbl = "block text-xs font-medium text-muted";

/** Cadastro de componente de uso interno: sem preço de venda; foco em quantidade, mínimo, compatibilidade e fornecedor. */
export function ComponentForm({ id, initial, categories, canManageCategories }: { id?: string; initial: ComponentDraft; categories: CategoryOpt[]; canManageCategories: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof ComponentDraft>(k: K, v: ComponentDraft[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const cost = parseCost(f.cost_price);
    if (Number.isNaN(cost)) { setMsg({ ok: false, text: "Custo inválido. Use, por exemplo, 180,00." }); return; }
    const min = Number(f.low_stock_threshold || 0), init = Number(f.initial_stock || 0);
    if (!Number.isInteger(min) || min < 0) { setMsg({ ok: false, text: "Estoque mínimo inválido." }); return; }
    if (!id && (!Number.isInteger(init) || init < 0)) { setMsg({ ok: false, text: "Quantidade inicial inválida." }); return; }
    setBusy(true); setMsg(null);
    const payload: Record<string, unknown> = {
      name: f.name.trim(), category_id: f.category_id || null, sku: f.sku.trim() || null, low_stock_threshold: min,
      compatibility: f.compatibility, supplier: f.supplier, cost_price: cost === null ? "" : cost, notes: f.notes, archived: f.archived,
    };
    if (!id) payload.initial_stock = init;
    const { data, error } = await createClient().rpc("repair_save_component", { p_id: id ?? null, p_data: payload });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: friendlyError(error) }); return; }
    if (!id) { router.push(`/admin/estoque/interno/${(data as { id: string }).id}?novo=1`); return; }
    setMsg({ ok: true, text: "Componente salvo." });
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Identificação</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={`${lbl} sm:col-span-2`}>Nome do componente *
            <input required minLength={2} maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex.: Tela iPhone 11 (incell)" className="adm-input mt-1" />
          </label>
          <label className={lbl}>Categoria
            <select value={f.category_id} onChange={(e) => set("category_id", e.target.value)} className="adm-input mt-1">
              <option value="">Sem categoria</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {canManageCategories && <Link href="/admin/estoque/categorias?tipo=interno" className="mt-1 inline-block font-semibold text-accent underline-offset-4 hover:underline">Gerenciar categorias</Link>}
          </label>
          <label className={lbl}>Código interno (SKU)
            <input maxLength={60} value={f.sku} onChange={(e) => set("sku", e.target.value)} placeholder="Opcional" className="adm-input mt-1" />
          </label>
          <label className={`${lbl} sm:col-span-2`}>Compatibilidade
            <input maxLength={500} value={f.compatibility} onChange={(e) => set("compatibility", e.target.value)} placeholder="Ex.: iPhone 11, iPhone XR" className="adm-input mt-1" />
            <span className="mt-1 block text-[11px]">Ajuda o técnico a achar a peça certa na OS (a busca considera este campo).</span>
          </label>
        </div>
      </section>

      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Estoque e reposição</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {!id && (
            <label className={lbl}>Quantidade atual
              <input inputMode="numeric" value={f.initial_stock} onChange={(e) => set("initial_stock", e.target.value.replace(/\D/g, ""))} className="adm-input mt-1" />
            </label>
          )}
          <label className={lbl}>Estoque mínimo
            <input inputMode="numeric" value={f.low_stock_threshold} onChange={(e) => set("low_stock_threshold", e.target.value.replace(/\D/g, ""))} className="adm-input mt-1" />
          </label>
          <label className={lbl}>Custo unitário (R$)
            <input inputMode="decimal" value={f.cost_price} onChange={(e) => set("cost_price", e.target.value)} placeholder="Opcional" className="adm-input mt-1" />
          </label>
          <label className={`${lbl} col-span-2 sm:col-span-1`}>Fornecedor
            <input maxLength={120} value={f.supplier} onChange={(e) => set("supplier", e.target.value)} placeholder="Opcional" className="adm-input mt-1" />
          </label>
        </div>
        <p className="text-xs text-muted">Abaixo do mínimo, o componente aparece em “Peças a repor” no dashboard e no estoque. {id ? "A quantidade muda pelos botões Entrada / Saída / Contagem e pela baixa automática das OS." : "Depois do cadastro, a quantidade muda por Entrada / Saída / Contagem e pela baixa automática das OS."}</p>
        <NoteFields defs={[{ key: "notes", label: "Observação", value: f.notes, onChange: (v) => set("notes", v), maxLength: 1000, hint: "Ex.: testar touch antes de fechar o aparelho." }]} />
        {id && (
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={f.archived} onChange={(e) => set("archived", e.target.checked)} className="size-5 accent-[var(--accent)]" />
            Arquivado (não aparece mais para escolher na OS; o histórico é mantido)
          </label>
        )}
      </section>

      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{msg.text}</p>}
      <button type="submit" disabled={busy} className="adm-btn adm-btn-primary w-full sm:w-auto"><Save size={16} /> {busy ? "Salvando..." : id ? "Salvar alterações" : "Cadastrar componente"}</button>
    </form>
  );
}
