"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Package, Plus, Save, Trash2, Wrench } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { formatBRL } from "@/lib/format";
import { parseMoney } from "@/lib/admin/products";
import { itemsEditable } from "@/lib/repair/status";
import { ITEM_KIND_LABEL, type ItemKind, type OsDetail, type PartOption, type ServiceCatalogItem } from "@/lib/repair/types";
import { filterParts } from "@/lib/repair/data";

type Row = { key: string; kind: ItemKind; variant_id: string | null; description: string; quantity: string; unit_price: string; consumed: boolean };
const num = (s: string) => { const n = parseMoney(s); return Number.isFinite(n) ? n : 0; };
const qtyOf = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : 0);
const uid = () => crypto.randomUUID();

/** Orçamento da OS: serviços, peças do estoque e itens avulsos. O total é recalculado no banco. */
export function OsItemsEditor({ order, parts, services }: { order: OsDetail; parts: PartOption[]; services: ServiceCatalogItem[] }) {
  const router = useRouter();
  const editable = itemsEditable(order.status);
  const [rows, setRows] = useState<Row[]>(order.service_order_items.map((i) => ({
    key: i.id, kind: i.kind, variant_id: i.variant_id, description: i.description, quantity: String(i.quantity),
    unit_price: Number(i.unit_price).toFixed(2), consumed: i.stock_consumed,
  })));
  const [partQ, setPartQ] = useState("");
  const [partKind, setPartKind] = useState<"internal" | "sale">(parts.some((p) => p.kind === "internal") ? "internal" : "sale");
  const [serviceId, setServiceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const stockOf = useMemo(() => new Map(parts.map((p) => [p.id, p.stock])), [parts]);
  const kindOf = useMemo(() => new Map(parts.map((p) => [p.id, p.kind])), [parts]);
  const filtered = useMemo(() => filterParts(parts, partQ, partKind, 8), [parts, partQ, partKind]);

  const sub = rows.reduce((s, r) => s + qtyOf(r.quantity) * num(r.unit_price), 0);
  const upd = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function addService() {
    const s = services.find((x) => x.id === serviceId);
    if (!s) return;
    setRows((rs) => [...rs, { key: uid(), kind: "service", variant_id: null, description: s.name, quantity: "1", unit_price: Number(s.price).toFixed(2), consumed: false }]);
    setServiceId("");
  }
  function addPart(p: PartOption) {
    const existing = rows.find((r) => r.variant_id === p.id && !r.consumed);
    if (existing) { upd(existing.key, { quantity: String(qtyOf(existing.quantity) + 1) }); setPartQ(""); return; }
    setRows((rs) => [...rs, { key: uid(), kind: "part", variant_id: p.id, description: p.label, quantity: "1", unit_price: Number(p.price).toFixed(2), consumed: false }]);
    setPartQ("");
  }

  async function save() {
    if (busy || !editable) return;
    setMsg(null);
    for (const r of rows) {
      if (!r.description.trim()) { setMsg({ ok: false, text: "Descreva todos os itens." }); return; }
      if (qtyOf(r.quantity) < 1) { setMsg({ ok: false, text: `Quantidade inválida em “${r.description}”.` }); return; }
      if (!Number.isFinite(parseMoney(r.unit_price)) || parseMoney(r.unit_price) < 0) { setMsg({ ok: false, text: `Valor inválido em “${r.description}”.` }); return; }
    }
    setBusy(true);
    const items = rows.map((r) => ({ kind: r.kind, variant_id: r.variant_id, description: r.description.trim(), quantity: qtyOf(r.quantity), unit_price: parseMoney(r.unit_price) }));
    const { error } = await createClient().rpc("repair_save_service_items", { p_id: order.id, p_items: items });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: friendlyError(error) }); return; }
    setMsg({ ok: true, text: "Orçamento salvo." });
    router.refresh();
  }

  return (
    <section className="adm-card space-y-4 p-4 sm:p-5" aria-label="Orçamento">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">Orçamento: serviços e peças</h2>
        {!editable && <span className="adm-badge bg-surface-2 text-muted">Itens bloqueados neste status</span>}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-muted">Nenhum item ainda. Adicione os serviços e as peças abaixo.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const stock = r.variant_id ? stockOf.get(r.variant_id) : undefined;
            const short = r.kind === "part" && stock !== undefined && !r.consumed && qtyOf(r.quantity) > stock;
            return (
              <li key={r.key} className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="flex items-start gap-2">
                  <span className="adm-badge mt-1 shrink-0 bg-accent/15 text-accent">{ITEM_KIND_LABEL[r.kind]}</span>
                  <input value={r.description} onChange={(e) => upd(r.key, { description: e.target.value })} disabled={!editable} maxLength={200} aria-label="Descrição do item" className="adm-input min-w-0 flex-1" />
                  {editable && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remover ${r.description}`} className="adm-btn adm-btn-danger size-11 min-h-0 shrink-0 p-0"><Trash2 size={16} /></button>}
                </div>
                <div className="mt-2 grid grid-cols-3 items-end gap-2">
                  <label className="text-xs font-medium text-muted">Qtd.<input inputMode="numeric" value={r.quantity} onChange={(e) => upd(r.key, { quantity: e.target.value })} disabled={!editable} className="adm-input mt-1 text-center" /></label>
                  <label className="text-xs font-medium text-muted">Valor unit. (R$)<input inputMode="decimal" value={r.unit_price} onChange={(e) => upd(r.key, { unit_price: e.target.value })} disabled={!editable} className="adm-input mt-1" /></label>
                  <p className="pb-2.5 text-right text-sm font-bold text-ink">{formatBRL(qtyOf(r.quantity) * num(r.unit_price))}</p>
                </div>
                {r.kind === "part" && r.variant_id && (
                  <p className={`mt-1 text-xs ${short ? "font-semibold text-bad" : "text-muted"}`}>
                    {kindOf.get(r.variant_id) === "internal" && !r.consumed && num(r.unit_price) === 0 ? "Componente interno: informe o valor cobrado da peça ou deixe 0 se já está incluído no serviço. " : ""}
                    {r.consumed ? "Peça já baixada do estoque." : stock === undefined ? "Peça do estoque." : short ? `Estoque insuficiente (${stock} un.). A conclusão da OS será bloqueada.` : `Em estoque: ${stock} un. A baixa acontece ao concluir o serviço.`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editable && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-line p-3">
            <p className="flex items-center gap-1.5 text-sm font-bold text-ink"><Wrench size={15} /> Serviço do catálogo</p>
            <div className="flex gap-2">
              <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} aria-label="Serviço do catálogo" className="adm-input min-w-0 flex-1">
                <option value="">Escolha...</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {formatBRL(Number(s.price))}</option>)}
              </select>
              <button type="button" disabled={!serviceId} onClick={addService} aria-label="Adicionar serviço" className="adm-btn shrink-0"><Plus size={15} /></button>
            </div>
            <button type="button" onClick={() => setRows((rs) => [...rs, { key: uid(), kind: "service", variant_id: null, description: "", quantity: "1", unit_price: "0.00", consumed: false }])} className="text-xs font-semibold text-accent underline-offset-4 hover:underline">+ Serviço avulso</button>
          </div>
          <div className="space-y-2 rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-bold text-ink"><Package size={15} /> Peça do estoque</p>
              <div role="tablist" aria-label="Tipo de peça" className="flex gap-1 rounded-lg bg-surface-2 p-0.5 text-xs font-semibold">
                {([["internal", "Uso interno"], ["sale", "Produtos"]] as const).map(([k, l]) => (
                  <button key={k} type="button" role="tab" aria-selected={partKind === k} onClick={() => setPartKind(k)}
                    className={`rounded-md px-2.5 py-1.5 transition ${partKind === k ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>{l}</button>
                ))}
              </div>
            </div>
            <input value={partQ} onChange={(e) => setPartQ(e.target.value)} placeholder="Buscar por nome ou modelo (ex.: tela A54)" aria-label="Buscar peça" className="adm-input" />
            <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-lg border border-line" aria-label="Peças encontradas">
              {filtered.length === 0 && <li className="p-3 text-sm text-muted">{partKind === "internal" ? "Nenhum componente encontrado. Cadastre em Estoque → Uso interno." : "Nenhum produto encontrado."}</li>}
              {filtered.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => addPart(p)} className="flex w-full items-center gap-3 p-2.5 text-left transition hover:bg-surface-2 active:bg-surface-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{p.label}</span>
                      {p.compatibility && <span className="block truncate text-xs text-muted">Compatível: {p.compatibility}</span>}
                    </span>
                    <span className={`shrink-0 text-xs font-bold ${p.stock > 0 ? "text-muted" : "text-bad"}`}>{p.stock} un.</span>
                    <Plus size={16} className="shrink-0 text-accent" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setRows((rs) => [...rs, { key: uid(), kind: "other", variant_id: null, description: "", quantity: "1", unit_price: "0.00", consumed: false }])} className="text-xs font-semibold text-accent underline-offset-4 hover:underline">+ Item avulso (sem estoque)</button>
          </div>
        </div>
      )}

      <div className="space-y-1 border-t border-line pt-3 text-sm">
        <div className="flex justify-between"><span className="text-muted">Subtotal (itens)</span><span className="font-semibold text-ink">{formatBRL(sub)}</span></div>
        {Number(order.discount) > 0 && <div className="flex justify-between"><span className="text-muted">Desconto</span><span className="font-semibold text-ink">− {formatBRL(Number(order.discount))}</span></div>}
        <div className="flex items-baseline justify-between"><span className="font-bold text-ink">Total da OS</span><span className="text-xl font-black text-ink">{formatBRL(Number(order.total))}</span></div>
        <p className="text-xs text-muted">Serviços {formatBRL(Number(order.services_amount))} · Peças {formatBRL(Number(order.parts_amount))} (valores salvos)</p>
      </div>

      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{msg.text}</p>}
      {editable && <button type="button" onClick={() => void save()} disabled={busy} className="adm-btn adm-btn-primary"><Save size={16} /> {busy ? "Salvando..." : "Salvar orçamento"}</button>}
    </section>
  );
}
