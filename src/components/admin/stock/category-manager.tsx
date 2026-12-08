"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import type { CategoryOpt, StockKind } from "@/lib/admin/stock";

/** Categorias de uma finalidade: criar, renomear e ativar/desativar (administrador ou gerente). */
export function CategoryManager({ kind, categories, counts }: { kind: StockKind; categories: CategoryOpt[]; counts: Record<string, number> }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(id: string | null, data: Record<string, unknown>) {
    setBusy(true); setError(null);
    const { error: err } = await createClient().rpc("repair_save_category", { p_id: id, p_data: { stock_kind: kind, ...data } });
    setBusy(false);
    if (err) { setError(friendlyError(err)); return false; }
    router.refresh();
    return true;
  }

  return (
    <div className="space-y-4">
      <form onSubmit={async (e) => { e.preventDefault(); if (name.trim().length >= 2 && (await save(null, { name: name.trim() }))) setName(""); }} className="adm-card flex flex-col gap-2 p-4 sm:flex-row">
        <input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required placeholder={kind === "internal" ? "Nova categoria (ex.: Flex e botões)" : "Nova categoria (ex.: Suportes)"} aria-label="Nome da nova categoria" className="adm-input min-w-0 flex-1" />
        <button disabled={busy} className="adm-btn adm-btn-primary"><Plus size={16} /> Criar categoria</button>
      </form>
      {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}
      <ul className="adm-card divide-y divide-line">
        {categories.length === 0 && <li className="p-5 text-center text-sm text-muted">Nenhuma categoria ainda.</li>}
        {categories.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
            {edit?.id === c.id ? (
              <form className="flex min-w-0 flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); if (await save(c.id, { name: edit.name.trim() })) setEdit(null); }}>
                <input autoFocus value={edit.name} onChange={(e) => setEdit({ id: c.id, name: e.target.value })} maxLength={60} aria-label="Novo nome" className="adm-input min-w-0 flex-1" />
                <button disabled={busy} aria-label="Salvar nome" className="adm-btn adm-btn-primary px-3"><Check size={16} /></button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${c.is_active === false ? "text-muted line-through" : "text-ink"}`}>{c.name}</span>
                  <span className="text-xs text-muted">{counts[c.id] ?? 0} item(ns){c.is_active === false ? " · inativa" : ""}</span>
                </span>
                <button type="button" onClick={() => setEdit({ id: c.id, name: c.name })} className="adm-btn min-h-10 px-3" aria-label={`Renomear ${c.name}`}><Pencil size={15} /></button>
                <button type="button" disabled={busy} onClick={() => void save(c.id, { name: c.name, is_active: c.is_active === false })} className="adm-btn min-h-10 px-3">
                  {c.is_active === false ? "Reativar" : "Desativar"}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
