"use client";

import { useState } from "react";
import { ChevronDown, Minus, Plus, RotateCcw, Trash2, X } from "lucide-react";
import {
  MAX_OPTIONS, OPTION_SUGGESTIONS, SIZE_PRESETS, STATUS_TEXT, addOption, addValue, isColorName, isSizeName, patchRow, removeOption,
  removeRow, removeValue, renameOption, rowLabel, rowStatus, setHasOptions, setSwatch, summary,
  type RowDraft, type RowStatus, type VariantsDraft,
} from "@/lib/admin/variants";

type Props = {
  draft: VariantsDraft;
  setDraft: (fn: (d: VariantsDraft) => VariantsDraft) => void;
  /** Cadastro novo ou produto simples: permite ligar/desligar "tem variações". */
  canToggle: boolean;
};

const TONE: Record<RowStatus, string> = {
  ok: "bg-good/15 text-good", low: "bg-warn/15 text-warn", out: "bg-bad/15 text-bad", inactive: "bg-surface-2 text-muted",
};
const sub = "text-xs font-medium text-muted";
const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : 0);
const changed = (r: RowDraft) => !r.id || (r.orig !== null && (String(r.orig.stock) !== r.stock.trim() || r.orig.is_active !== r.is_active));

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-line"}`}>
      <span className={`absolute top-0.5 size-6 rounded-full bg-surface shadow transition-all ${on ? "left-[1.35rem]" : "left-0.5"}`} />
    </button>
  );
}

function StockCell({ r, onChange, big = false }: { r: RowDraft; onChange: (stock: string) => void; big?: boolean }) {
  const n = num(r.stock);
  const step = (d: number) => onChange(String(Math.max(0, n + d)));
  const btn = "grid shrink-0 place-items-center rounded-lg border border-line bg-surface text-ink transition active:scale-90 disabled:opacity-30";
  const size = big ? "size-12" : "size-9";
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" aria-label="Diminuir estoque" disabled={n <= 0} onClick={() => step(-1)} className={`${btn} ${size}`}><Minus size={16} /></button>
      <input type="number" inputMode="numeric" min={0} value={r.stock} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.currentTarget.select()}
        aria-label={`Estoque de ${rowLabel(r) || "produto"}`}
        className={`adm-input !min-h-0 text-center font-bold ${big ? "!h-12 w-20 text-lg" : "!h-9 w-16"} ${changed(r) ? "ring-2 ring-accent/40" : ""}`} />
      <button type="button" aria-label="Aumentar estoque" onClick={() => step(1)} className={`${btn} ${size}`}><Plus size={16} /></button>
    </div>
  );
}

function OptionBlock({ i, draft, setDraft }: { i: number; draft: VariantsDraft; setDraft: Props["setDraft"] }) {
  const o = draft.options[i];
  const [text, setText] = useState("");
  const color = isColorName(o.name);
  function commit() {
    const parts = text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length) setDraft((d) => parts.reduce((acc, p) => addValue(acc, i, p), d));
    setText("");
  }
  return (
    <div className="adm-card space-y-3 p-4">
      <div className="flex items-center gap-2">
        <input value={o.name} onChange={(e) => setDraft((d) => renameOption(d, i, e.target.value))} list="option-suggestions" placeholder="Nome da opção (ex.: Cor)"
          aria-label={`Nome da opção ${i + 1}`} className="adm-input font-bold" />
        <button type="button" aria-label={`Remover a opção ${o.name || i + 1}`} onClick={() => setDraft((d) => removeOption(d, i))} className="adm-btn adm-btn-danger size-11 min-h-0 shrink-0 p-0"><Trash2 size={16} /></button>
      </div>

      {o.values.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={`Valores de ${o.name}`}>
          {o.values.map((v) => (
            <li key={v} className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 py-1 pl-1.5 pr-1 text-sm font-medium text-ink">
              {color && (
                <label className="relative size-6 cursor-pointer overflow-hidden rounded-full border border-line" style={{ background: draft.swatches[v.toLowerCase()] ?? "repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 50% / 8px 8px" }} title="Escolher amostra da cor">
                  <input type="color" value={draft.swatches[v.toLowerCase()] ?? "#999999"} onChange={(e) => setDraft((d) => setSwatch(d, v, e.target.value))} aria-label={`Amostra de ${v}`} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                </label>
              )}
              <span className="pl-1">{v}</span>
              <button type="button" aria-label={`Remover ${v}`} onClick={() => setDraft((d) => removeValue(d, i, v))} className="grid size-6 place-items-center rounded-full text-muted transition hover:bg-line hover:text-ink"><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={60}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); commit(); } }}
          placeholder={color ? "Ex.: Preto, Branco, Azul" : isSizeName(o.name) ? "Ex.: P, M, G" : "Digite um valor e pressione Enter"} aria-label={`Adicionar valor em ${o.name || "opção"}`} className="adm-input" />
        <button type="button" onClick={commit} disabled={!text.trim()} className="adm-btn shrink-0"><Plus size={16} /> Adicionar</button>
      </div>

      {isSizeName(o.name) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={sub}>Atalhos:</span>
          {SIZE_PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => setDraft((d) => p.values.reduce((acc, v) => addValue(acc, i, v), d))} className="adm-chip">{p.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function VariantEditor({ draft, setDraft, canToggle }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [qty, setQty] = useState("");

  const live = draft.rows.filter((r) => !r.removed);
  const sum = summary(draft);
  const grid = draft.hasOptions && draft.options.length > 0 && draft.rows.some((r) => r.values.length === draft.options.length);
  const simple = !draft.hasOptions || draft.options.length === 0;
  const simpleRow = draft.rows.find((r) => !r.removed && r.values.length === 0);
  const pending = draft.rows.filter((r) => r.values.length > 0 || draft.options.length === 0);
  const sel = live.filter((r) => selected.has(r.key));
  const allSelected = live.length > 0 && sel.length === live.length;

  const toggleSel = (k: string) => setSelected((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const toggleOpen = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const edit = (k: string, patch: Partial<RowDraft>) => setDraft((d) => patchRow(d, k, patch));

  // Edição em massa: atua só nas linhas selecionadas (nada é gravado até confirmar o salvamento)
  function bulk(fn: (r: RowDraft) => Partial<RowDraft>) {
    const keys = new Set(sel.map((r) => r.key));
    setDraft((d) => ({ ...d, rows: d.rows.map((r) => (keys.has(r.key) ? { ...r, ...fn(r) } : r)) }));
  }
  const n = num(qty);
  const qtyOk = /^\d+$/.test(qty.trim());

  function selectValue(i: number, v: string) {
    const keys = live.filter((r) => (r.values[i] ?? "").toLowerCase() === v.toLowerCase()).map((r) => r.key);
    setSelected((s) => { const nx = new Set(s); const all = keys.every((k) => nx.has(k)); keys.forEach((k) => (all ? nx.delete(k) : nx.add(k))); return nx; });
  }

  const details = (r: RowDraft) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <label className={sub}>SKU <span className="font-normal">(opcional)</span><input value={r.sku} onChange={(e) => edit(r.key, { sku: e.target.value })} maxLength={40} className="adm-input mt-1" /></label>
      <label className={sub}>Preço próprio <span className="font-normal">(opcional)</span><input inputMode="decimal" value={r.price_override} onChange={(e) => edit(r.key, { price_override: e.target.value })} placeholder="usa o do produto" className="adm-input mt-1" /></label>
      <label className={sub}>Avisar estoque baixo em<input type="number" inputMode="numeric" min={0} value={r.low_stock_threshold} onChange={(e) => edit(r.key, { low_stock_threshold: e.target.value })} className="adm-input mt-1" /></label>
    </div>
  );

  return (
    <section className="space-y-4" aria-label="Variações e estoque">
      <div>
        <h2 className="text-base font-bold text-ink">Variações e estoque</h2>
        <p className="text-sm text-muted">Cada combinação tem o seu próprio estoque. Nada é gravado até você salvar.</p>
      </div>

      {/* Estoque total: soma das variações (cada variação continua com o seu número) */}
      <div className="adm-card flex flex-wrap items-center justify-between gap-4 p-4">
        <div>
          <p className={sub}>Estoque total do produto</p>
          <p className="text-3xl font-black text-ink">{sum.total} <span className="text-base font-semibold text-muted">un.</span></p>
          <p className="text-xs text-muted">Soma de {sum.count} {sum.count === 1 ? "variação ativa" : "variações"}. Cada linha abaixo tem o seu próprio estoque.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sum.out > 0 && <span className="adm-badge bg-bad/15 text-bad">{sum.out} esgotada{sum.out > 1 ? "s" : ""}</span>}
          {sum.low > 0 && <span className="adm-badge bg-warn/15 text-warn">{sum.low} com estoque baixo</span>}
          {sum.out === 0 && sum.low === 0 && <span className="adm-badge bg-good/15 text-good">Tudo disponível</span>}
        </div>
      </div>

      {canToggle && (
        <div className="adm-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="text-sm font-bold text-ink">Este produto tem variações?</p>
            <p className="text-xs text-muted">Ex.: cores, tamanhos, modelos. Se não, é só informar o estoque.</p>
          </div>
          <div className="flex rounded-xl border border-line p-1" role="radiogroup" aria-label="Tem variações">
            {[{ v: false, t: "Não" }, { v: true, t: "Sim" }].map((o) => (
              <button key={o.t} type="button" role="radio" aria-checked={draft.hasOptions === o.v} onClick={() => setDraft((d) => setHasOptions(d, o.v))}
                className={`min-h-10 rounded-lg px-5 text-sm font-semibold transition ${draft.hasOptions === o.v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{o.t}</button>
            ))}
          </div>
        </div>
      )}

      {draft.hasOptions && (
        <div className="space-y-3">
          <datalist id="option-suggestions">{OPTION_SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
          {draft.options.map((_, i) => <OptionBlock key={i} i={i} draft={draft} setDraft={setDraft} />)}
          {draft.options.length < MAX_OPTIONS && (
            <div className="flex flex-wrap items-center gap-2">
              <span className={sub}>Adicionar opção:</span>
              {OPTION_SUGGESTIONS.filter((s) => !draft.options.some((o) => o.name.toLowerCase() === s.toLowerCase())).map((s) => (
                <button key={s} type="button" onClick={() => setDraft((d) => addOption(d, s))} className="adm-chip"><Plus size={14} /> {s}</button>
              ))}
              <button type="button" onClick={() => setDraft((d) => ({ ...addOption(d, `Opção ${d.options.length + 1}`) }))} className="adm-chip"><Plus size={14} /> Outra</button>
            </div>
          )}
          {draft.options.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">Escolha acima uma opção (ex.: Cor ou Tamanho) para começar.</p>}
        </div>
      )}

      {/* Produto simples: um único campo de estoque */}
      {simple && simpleRow && (
        <div className="adm-card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-bold text-ink">Estoque</p><span className={`adm-badge mt-1 ${TONE[rowStatus(simpleRow)]}`}>{STATUS_TEXT[rowStatus(simpleRow)]}</span></div>
            <StockCell r={simpleRow} big onChange={(stock) => edit(simpleRow.key, { stock })} />
          </div>
          <button type="button" onClick={() => toggleOpen(simpleRow.key)} aria-expanded={open.has(simpleRow.key)} className="flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
            Mais detalhes <ChevronDown size={14} className={open.has(simpleRow.key) ? "rotate-180" : ""} />
          </button>
          {open.has(simpleRow.key) && details(simpleRow)}
        </div>
      )}

      {/* Planilha de variações */}
      {grid && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={sub}>Selecionar:</span>
            {draft.options.flatMap((o, i) => o.values.map((v) => (
              <button key={`${i}-${v}`} type="button" onClick={() => selectValue(i, v)} className="adm-chip" title={`Selecionar todas com ${o.name} = ${v}`}>{v}</button>
            )))}
          </div>

          {sel.length > 0 && (
            <div className="adm-card sticky top-2 z-20 space-y-3 border-accent p-3 shadow-lg" role="region" aria-label="Edição em massa">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-ink">{sel.length} selecionada{sel.length > 1 ? "s" : ""}</p>
                <button type="button" onClick={() => setSelected(new Set())} className="text-xs font-semibold text-muted underline">Limpar seleção</button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input type="number" inputMode="numeric" min={0} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qtd." aria-label="Quantidade para a edição em massa" className="adm-input !w-24 text-center" />
                <button type="button" disabled={!qtyOk} onClick={() => bulk(() => ({ stock: String(n) }))} className="adm-btn">Definir</button>
                <button type="button" disabled={!qtyOk} onClick={() => bulk((r) => ({ stock: String(num(r.stock) + n) }))} className="adm-btn">Somar</button>
                <button type="button" disabled={!qtyOk} onClick={() => bulk((r) => ({ stock: String(Math.max(0, num(r.stock) - n)) }))} className="adm-btn">Subtrair</button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => bulk(() => ({ is_active: true }))} className="adm-btn">Ativar</button>
                <button type="button" onClick={() => bulk(() => ({ is_active: false }))} className="adm-btn">Desativar</button>
                <button type="button" onClick={() => { const keys = sel.map((r) => r.key); setDraft((d) => keys.reduce((acc, k) => removeRow(acc, k), d)); setSelected(new Set()); }} className="adm-btn adm-btn-danger"><Trash2 size={15} /> Excluir</button>
              </div>
              <p className="text-xs text-muted">As mudanças aparecem na lista e só valem depois de “Salvar”. Antes disso você confere tudo.</p>
            </div>
          )}

          {/* Computador e tablet: tabela */}
          <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
            <table className="adm-table">
              <thead>
                <tr>
                  <th className="w-10"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(live.map((r) => r.key)))} aria-label="Selecionar todas" className="size-5 accent-[var(--accent)]" /></th>
                  {draft.options.map((o, i) => <th key={i}>{o.name || "Opção"}</th>)}
                  <th>Estoque</th><th>Situação</th><th>Ativa</th><th className="w-24 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((r) => {
                  const st = rowStatus(r);
                  return (
                    <RowFragment key={r.id ?? r.key} open={open.has(r.key)} colSpan={draft.options.length + 5}
                      detail={!r.removed && open.has(r.key) ? details(r) : null}>
                      <tr className={`${r.removed ? "opacity-50" : ""} ${changed(r) && !r.removed ? "bg-accent/5" : ""}`}>
                        <td><input type="checkbox" disabled={r.removed} checked={selected.has(r.key)} onChange={() => toggleSel(r.key)} aria-label={`Selecionar ${rowLabel(r)}`} className="size-5 accent-[var(--accent)]" /></td>
                        {r.values.map((v, i) => <td key={i} className={`font-semibold ${r.removed ? "line-through" : ""}`}>{v}{!r.id && !r.removed && i === r.values.length - 1 && <span className="adm-badge ml-2 bg-accent text-accent-ink">Nova</span>}</td>)}
                        <td>{r.removed ? <span className="text-xs font-semibold text-bad">Será excluída</span> : <StockCell r={r} onChange={(stock) => edit(r.key, { stock })} />}</td>
                        <td>{!r.removed && <span className={`adm-badge ${TONE[st]}`}>{STATUS_TEXT[st]}</span>}</td>
                        <td>{!r.removed && <Switch on={r.is_active} onChange={(v) => edit(r.key, { is_active: v })} label={`Variação ${rowLabel(r)} ativa`} />}</td>
                        <td className="text-right">
                          {r.removed ? (
                            <button type="button" onClick={() => edit(r.key, { removed: false })} className="adm-btn min-h-9 px-3 text-xs"><RotateCcw size={14} /> Restaurar</button>
                          ) : (
                            <div className="flex justify-end gap-1.5">
                              <button type="button" aria-label="Mais detalhes" aria-expanded={open.has(r.key)} onClick={() => toggleOpen(r.key)} className="adm-btn size-9 min-h-0 p-0"><ChevronDown size={16} className={open.has(r.key) ? "rotate-180" : ""} /></button>
                              <button type="button" aria-label={`Excluir ${rowLabel(r)}`} onClick={() => setDraft((d) => removeRow(d, r.key))} className="adm-btn adm-btn-danger size-9 min-h-0 p-0"><Trash2 size={15} /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    </RowFragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Celular: um cartão por variação, com botões grandes */}
          <ul className="space-y-3 md:hidden">
            {pending.map((r) => {
              const st = rowStatus(r);
              return (
                <li key={r.id ?? r.key} className={`adm-card space-y-3 p-4 ${r.removed ? "opacity-60" : ""} ${changed(r) && !r.removed ? "border-accent" : ""}`}>
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex min-w-0 items-center gap-3">
                      <input type="checkbox" disabled={r.removed} checked={selected.has(r.key)} onChange={() => toggleSel(r.key)} aria-label={`Selecionar ${rowLabel(r)}`} className="size-6 shrink-0 accent-[var(--accent)]" />
                      <span className={`truncate text-base font-bold text-ink ${r.removed ? "line-through" : ""}`}>{rowLabel(r)}</span>
                    </label>
                    {r.removed ? <span className="text-xs font-semibold text-bad">Será excluída</span> : <span className={`adm-badge shrink-0 ${TONE[st]}`}>{!r.id ? "Nova · " : ""}{STATUS_TEXT[st]}</span>}
                  </div>
                  {r.removed ? (
                    <button type="button" onClick={() => edit(r.key, { removed: false })} className="adm-btn w-full"><RotateCcw size={15} /> Restaurar</button>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <StockCell r={r} big onChange={(stock) => edit(r.key, { stock })} />
                        <div className="flex items-center gap-2"><span className={sub}>Ativa</span><Switch on={r.is_active} onChange={(v) => edit(r.key, { is_active: v })} label={`Variação ${rowLabel(r)} ativa`} /></div>
                      </div>
                      <div className="flex items-center justify-between">
                        <button type="button" onClick={() => toggleOpen(r.key)} aria-expanded={open.has(r.key)} className="flex min-h-10 items-center gap-1 text-xs font-semibold text-muted">Mais detalhes <ChevronDown size={14} className={open.has(r.key) ? "rotate-180" : ""} /></button>
                        <button type="button" onClick={() => setDraft((d) => removeRow(d, r.key))} className="flex min-h-10 items-center gap-1 text-xs font-semibold text-bad"><Trash2 size={14} /> Excluir</button>
                      </div>
                      {open.has(r.key) && details(r)}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Uma linha da tabela + (opcional) a linha de detalhes logo abaixo. */
function RowFragment({ children, detail, colSpan }: { children: React.ReactNode; open: boolean; detail: React.ReactNode; colSpan: number }) {
  return (
    <>
      {children}
      {detail && <tr><td colSpan={colSpan} className="bg-surface-2">{detail}</td></tr>}
    </>
  );
}
