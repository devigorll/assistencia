"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

export type NoteDef = {
  key: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  /** Sempre aberto (campo obrigatório ou principal). */
  required?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  hint?: string;
};

const lbl = "block text-xs font-medium text-muted";

/** Caixa de texto compacta: começa com 2 linhas, cresce com o texto até um limite e mostra o contador só perto do fim. */
export function NoteTextarea({ def, onClose }: { def: NoteDef; onClose?: () => void }) {
  const near = def.value.length > def.maxLength * 0.8;
  return (
    <label className={lbl}>
      <span className="flex items-center justify-between gap-2">
        <span>{def.label}{def.required && !def.readOnly ? " *" : ""}</span>
        <span className="flex items-center gap-2">
          {near && <span className="tabular-nums">{def.value.length}/{def.maxLength}</span>}
          {onClose && !def.value && (
            <button type="button" onClick={onClose} aria-label={`Fechar ${def.label}`} className="grid size-6 place-items-center rounded-md text-muted hover:bg-surface-2"><X size={14} /></button>
          )}
        </span>
      </span>
      <textarea value={def.value} onChange={(e) => def.onChange(e.target.value)} readOnly={def.readOnly} required={def.required && !def.readOnly}
        maxLength={def.maxLength} rows={2} placeholder={def.placeholder} className="adm-input mt-1 !h-auto" />
      {def.hint && <span className="mt-1 block text-[11px] text-muted">{def.hint}</span>}
    </label>
  );
}

/**
 * Grupo de campos de texto longos. Os obrigatórios e os já preenchidos aparecem abertos; os opcionais vazios viram
 * botões "+ Adicionar …" que abrem só o campo escolhido. Resolve o formulário "gigante" no celular sem esconder nada.
 */
export function NoteFields({ defs }: { defs: NoteDef[] }) {
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const isOpen = (d: NoteDef) => d.required || d.value.trim() !== "" || opened.has(d.key);
  const open = defs.filter((d) => isOpen(d) && !(d.readOnly && !d.value.trim() && !d.required));
  const closed = defs.filter((d) => !isOpen(d) && !d.readOnly);

  return (
    <div className="space-y-3">
      {open.map((d) => (
        <NoteTextarea key={d.key} def={d} onClose={!d.required && opened.has(d.key) ? () => setOpened((s) => { const n = new Set(s); n.delete(d.key); return n; }) : undefined} />
      ))}
      {closed.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {closed.map((d) => (
            <button key={d.key} type="button" className="adm-add-field" onClick={() => setOpened((s) => new Set(s).add(d.key))}>
              <Plus size={14} /> {d.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
