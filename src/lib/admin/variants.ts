// Modelo de edição das variações (sem imports de servidor: roda no navegador e é fácil de testar).
// Ideia central: o administrador define OPÇÕES (Cor, Tamanho, Modelo...) com seus VALORES e o sistema gera as
// combinações. Cada combinação é uma linha com estoque próprio, editável como numa planilha.
import { parseMoney, variantLabel, type AdminProduct } from "@/lib/admin/products";

export type OptionDraft = { name: string; values: string[] };
export type RowOrig = { stock: number; is_active: boolean; sku: string; price_override: string; low_stock_threshold: string };
export type RowDraft = {
  key: string;                 // combinação normalizada ("preto|p"); "" no produto simples
  id: string | null;           // null = variação nova
  values: string[];            // um valor por opção, na ordem das opções
  stock: string;               // texto digitado
  is_active: boolean;
  removed: boolean;            // marcada para exclusão (só existentes; dá para restaurar)
  sku: string; price_override: string; low_stock_threshold: string;
  orig: RowOrig | null;        // como estava ao abrir (para destacar e listar alterações)
};
export type VariantsDraft = {
  hasOptions: boolean;
  options: OptionDraft[];
  rows: RowDraft[];
  swatches: Record<string, string>; // amostra de cor por valor (minúsculo), só para a opção "Cor"
};

export const MAX_OPTIONS = 3;
export const MAX_VALUES = 30;
export const MAX_VARIANTS = 200;
export const OPTION_SUGGESTIONS = ["Cor", "Tamanho", "Modelo", "Material"];
export const SIZE_PRESETS = [
  { label: "PP · P · M · G · GG", values: ["PP", "P", "M", "G", "GG"] },
  { label: "36 a 44", values: ["36", "38", "40", "42", "44"] },
  { label: "Único", values: ["Único"] },
];

export const isColorName = (n: string) => /^(cor|cores|color)$/i.test(n.trim());
export const isSizeName = (n: string) => /^(tamanho|tam|size)$/i.test(n.trim());
const norm = (s: string) => s.trim().replace(/\s+/g, " ");
export const keyOf = (values: string[]) => values.map((v) => v.trim().toLowerCase()).join("|");
export const labelOf = (values: string[]) => values.filter(Boolean).join(" / ");
const toInt = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN);

const SIZE_ORDER = ["pp", "p", "m", "g", "gg", "xg", "xgg", "exg"];
const rank = (v: string) => { const i = SIZE_ORDER.indexOf(v.toLowerCase()); return i === -1 ? 100 : i; };
/** Tamanhos seguem a ordem natural (PP, P, M, G...). Demais opções mantêm a ordem em que foram digitadas. */
function sortValues(name: string, values: string[]) {
  if (!isSizeName(name)) return values;
  return [...values].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "pt-BR", { numeric: true }));
}

const blankRow = (values: string[], stock = "0"): RowDraft => ({
  key: keyOf(values), id: null, values, stock, is_active: true, removed: false,
  sku: "", price_override: "", low_stock_threshold: "3", orig: null,
});
const withValues = (r: RowDraft, values: string[]): RowDraft => ({ ...r, values, key: keyOf(values) });

export const emptyDraft = (): VariantsDraft => ({ hasOptions: false, options: [], rows: [blankRow([])], swatches: {} });

/** Mantém as linhas na ordem das opções (ex.: Preto/P, Preto/M, Branco/P...). Linhas marcadas para excluir vão ao fim. */
function sortRows(d: VariantsDraft): VariantsDraft {
  const idx = (r: RowDraft) => r.values.map((v, i) => d.options[i]?.values.findIndex((x) => x.toLowerCase() === v.toLowerCase()) ?? 0);
  const rows = [...d.rows].sort((a, b) => {
    if (a.removed !== b.removed) return a.removed ? 1 : -1;
    const ia = idx(a), ib = idx(b);
    for (let i = 0; i < Math.max(ia.length, ib.length); i++) { const diff = (ia[i] ?? 0) - (ib[i] ?? 0); if (diff) return diff; }
    return 0;
  });
  return { ...d, rows };
}

/** Monta o rascunho a partir do produto salvo. NÃO cria combinações que o produto nunca teve. */
export function draftFromProduct(p: AdminProduct): VariantsDraft {
  let names = p.option_names ?? [];
  const vs = p.product_variants;
  // Produtos antigos que ainda não foram convertidos: tratam size/color como opções Cor e Tamanho
  if (names.length === 0 && vs.some((v) => (v.size || v.color) && !v.options?.["Cor"])) {
    names = ["Cor", "Tamanho"];
  }
  if (names.length === 0) {
    const v = vs[0];
    return {
      hasOptions: false, options: [], swatches: {},
      rows: v ? [{ ...blankRow([]), id: v.id, stock: String(v.stock), is_active: v.is_active, sku: v.sku ?? "",
        price_override: v.price_override !== null ? Number(v.price_override).toFixed(2) : "", low_stock_threshold: String(v.low_stock_threshold),
        orig: { stock: v.stock, is_active: v.is_active, sku: v.sku ?? "", price_override: v.price_override !== null ? Number(v.price_override).toFixed(2) : "", low_stock_threshold: String(v.low_stock_threshold) } }] : [blankRow([])],
    };
  }

  const legacy = !p.option_names?.length;
  const rows: RowDraft[] = vs.map((v) => {
    const values = names.map((n, i) => (legacy ? (i === 0 ? v.color : v.size) : (v.options?.[n] ?? "")));
    const po = v.price_override !== null ? Number(v.price_override).toFixed(2) : "";
    const orig: RowOrig = { stock: v.stock, is_active: v.is_active, sku: v.sku ?? "", price_override: po, low_stock_threshold: String(v.low_stock_threshold) };
    return { key: keyOf(values), id: v.id, values, stock: String(v.stock), is_active: v.is_active, removed: false, sku: orig.sku, price_override: po, low_stock_threshold: orig.low_stock_threshold, orig };
  });
  const options = names.map((name, i) => ({ name, values: sortValues(name, [...new Set(rows.map((r) => r.values[i]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))) }));
  const swatches: Record<string, string> = {};
  vs.forEach((v) => {
    const ci = names.findIndex(isColorName);
    if (ci >= 0 && v.color_hex) swatches[(legacy ? v.color : (v.options?.[names[ci]] ?? "")).toLowerCase()] = v.color_hex;
  });
  return sortRows({ hasOptions: true, options, rows, swatches });
}

// ---------- Operações sobre opções e valores (cada uma devolve um novo rascunho) ----------

export function setHasOptions(d: VariantsDraft, on: boolean): VariantsDraft {
  if (on === d.hasOptions) return d;
  if (on) return { ...d, hasOptions: true };
  // volta a produto simples (só no cadastro novo): fica uma única linha
  const first = d.rows.find((r) => !r.removed) ?? blankRow([]);
  return { hasOptions: false, options: [], swatches: {}, rows: [withValues(first, [])] };
}

export function addOption(d: VariantsDraft, name: string): VariantsDraft {
  const n = norm(name);
  if (!n || d.options.length >= MAX_OPTIONS || d.options.some((o) => o.name.toLowerCase() === n.toLowerCase())) return d;
  const hasRealRows = d.rows.some((r) => r.values.length > 0);
  // linhas já existentes ficam com o valor desta nova opção em branco até você informar o primeiro valor
  const rows = hasRealRows ? d.rows.map((r) => withValues(r, [...r.values, ""])) : d.rows;
  return { ...d, hasOptions: true, options: [...d.options, { name: n, values: [] }], rows };
}

export function renameOption(d: VariantsDraft, i: number, name: string): VariantsDraft {
  return { ...d, options: d.options.map((o, k) => (k === i ? { ...o, name: name.slice(0, 20) } : o)) };
}

export function removeOption(d: VariantsDraft, i: number): VariantsDraft {
  const options = d.options.filter((_, k) => k !== i);
  if (options.length === 0) {
    const first = d.rows.find((r) => !r.removed) ?? blankRow([]);
    const rest = d.rows.filter((r) => r !== first && r.id).map((r) => ({ ...withValues(r, []), removed: true }));
    return { hasOptions: true, options: [], swatches: {}, rows: [withValues(first, []), ...rest] };
  }
  // tira a coluna; combinações que ficarem iguais são unidas (as repetidas existentes são marcadas para excluir)
  const seen = new Set<string>();
  const rows: RowDraft[] = [];
  [...d.rows].sort((a, b) => Number(!!b.id) - Number(!!a.id)).forEach((r) => {
    const values = r.values.filter((_, k) => k !== i);
    const next = withValues(r, values);
    if (r.removed) { rows.push(next); return; }
    if (seen.has(next.key)) { if (r.id) rows.push({ ...next, removed: true, key: `${next.key}#${r.id}` }); return; }
    seen.add(next.key); rows.push(next);
  });
  return sortRows({ ...d, options, rows });
}

export function addValue(d: VariantsDraft, i: number, value: string): VariantsDraft {
  const v = norm(value).slice(0, 30);
  const o = d.options[i];
  if (!o || !v || o.values.length >= MAX_VALUES || o.values.some((x) => x.toLowerCase() === v.toLowerCase())) return d;
  const options = d.options.map((op, k) => (k === i ? { ...op, values: sortValues(op.name, [...op.values, v]) } : op));
  let rows = d.rows;

  // 1) linhas com este valor em branco (opção adicionada depois) assumem o valor
  const blanks = rows.filter((r) => !r.removed && r.values.length === options.length && r.values[i] === "");
  if (blanks.length) {
    rows = rows.map((r) => (blanks.includes(r) ? withValues(r, r.values.map((x, k) => (k === i ? v : x))) : r));
    return sortRows({ ...d, options, rows });
  }

  // 2) combinações novas: este valor com todos os valores das outras opções (precisam ter ao menos um)
  const others = options.map((op, k) => (k === i ? [v] : op.values));
  if (others.some((vals) => vals.length === 0)) {
    // ainda falta valor em outra opção: não há o que gerar agora
    return sortRows({ ...d, options, rows });
  }
  const combos = others.reduce<string[][]>((acc, vals) => acc.flatMap((a) => vals.map((x) => [...a, x])), [[]]);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  let adopt = rows.find((r) => r.values.length === 0 && !r.removed); // linha do produto simples
  const added: RowDraft[] = [];
  combos.forEach((values) => {
    const key = keyOf(values);
    const found = byKey.get(key);
    if (found) { if (found.removed) rows = rows.map((r) => (r === found ? { ...r, removed: false } : r)); return; }
    if (adopt) { const a = adopt; adopt = undefined; rows = rows.filter((r) => r !== a); added.push(withValues(a, values)); return; }
    added.push(blankRow(values));
  });
  if (rows.length + added.length > MAX_VARIANTS) return d;
  return sortRows({ ...d, options, rows: [...rows, ...added] });
}

export function removeValue(d: VariantsDraft, i: number, value: string): VariantsDraft {
  const options = d.options.map((op, k) => (k === i ? { ...op, values: op.values.filter((x) => x.toLowerCase() !== value.toLowerCase()) } : op));
  const rows = d.rows.flatMap((r) => {
    if ((r.values[i] ?? "").toLowerCase() !== value.toLowerCase()) return [r];
    return r.id ? [{ ...r, removed: true }] : [];
  });
  return sortRows({ ...d, options, rows });
}

export const setSwatch = (d: VariantsDraft, value: string, hex: string): VariantsDraft => {
  const swatches = { ...d.swatches };
  if (hex) swatches[value.toLowerCase()] = hex; else delete swatches[value.toLowerCase()];
  return { ...d, swatches };
};

export const patchRow = (d: VariantsDraft, key: string, patch: Partial<RowDraft>): VariantsDraft =>
  ({ ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });

/** Exclui: variação nova some; existente fica marcada (restaurável) e só é excluída ao salvar. */
export function removeRow(d: VariantsDraft, key: string): VariantsDraft {
  return sortRows({ ...d, rows: d.rows.flatMap((r) => (r.key !== key ? [r] : r.id ? [{ ...r, removed: true }] : [])) });
}

// ---------- Leitura / status ----------

export type RowStatus = "inactive" | "out" | "low" | "ok";
export function rowStatus(r: Pick<RowDraft, "stock" | "is_active" | "low_stock_threshold">): RowStatus {
  const n = toInt(r.stock);
  if (!r.is_active) return "inactive";
  if (n === 0) return "out";
  if (Number.isFinite(n) && n <= (toInt(r.low_stock_threshold) || 0)) return "low";
  return "ok";
}
export const STATUS_TEXT: Record<RowStatus, string> = { inactive: "Desativada", out: "Esgotado", low: "Estoque baixo", ok: "Disponível" };

export function summary(d: VariantsDraft) {
  const live = d.rows.filter((r) => !r.removed);
  const active = live.filter((r) => r.is_active);
  return {
    count: live.length,
    total: active.reduce((s, r) => s + (toInt(r.stock) || 0), 0),
    out: active.filter((r) => toInt(r.stock) === 0).length,
    low: active.filter((r) => rowStatus(r) === "low").length,
  };
}

export const rowLabel = (r: RowDraft) => labelOf(r.values);

// ---------- Validação, diferenças e envio ----------

export function validateDraft(d: VariantsDraft): string | null {
  const live = d.rows.filter((r) => !r.removed);
  if (live.length === 0) return "O produto precisa ter ao menos uma variação.";
  if (d.hasOptions && d.options.length > 0) {
    const names = d.options.map((o) => norm(o.name).toLowerCase());
    if (names.some((n) => !n)) return "Dê um nome a cada opção (ex.: Cor, Tamanho).";
    if (new Set(names).size !== names.length) return "Há duas opções com o mesmo nome.";
    const empty = d.options.find((o) => o.values.length === 0);
    if (empty) return `Adicione ao menos um valor em “${empty.name}”.`;
    if (live.some((r) => r.values.length !== d.options.length || r.values.some((v) => !v))) return "Há variações sem todos os valores. Complete as opções.";
  }
  const seen = new Set<string>();
  for (const r of live) {
    const name = rowLabel(r) || "Variação";
    if (seen.has(r.key)) return `“${name}” aparece duas vezes.`;
    seen.add(r.key);
    if (!Number.isFinite(toInt(r.stock))) return `${name}: o estoque deve ser um número inteiro (0 ou mais).`;
    if (r.low_stock_threshold.trim() && !Number.isFinite(toInt(r.low_stock_threshold))) return `${name}: o alerta de estoque baixo deve ser 0 ou mais.`;
    if (r.price_override.trim() && !(parseMoney(r.price_override) >= 0)) return `${name}: preço próprio inválido.`;
  }
  return null;
}

export type Change = { kind: "new" | "remove" | "stock" | "active" | "info"; label: string; detail: string };

/** Lista do que mudou em relação ao que foi aberto (mostrada antes de confirmar). */
export function diffDraft(d: VariantsDraft): Change[] {
  const out: Change[] = [];
  d.rows.forEach((r) => {
    const label = rowLabel(r) || "Estoque do produto";
    const stock = toInt(r.stock);
    if (!r.id) {
      if (!r.removed) out.push({ kind: "new", label, detail: `Nova variação · estoque inicial ${Number.isFinite(stock) ? stock : "?"}` });
      return;
    }
    const o = r.orig;
    if (r.removed) { out.push({ kind: "remove", label, detail: `Será excluída${o && o.stock > 0 ? ` (${o.stock} un. em estoque deixam de existir)` : ""}` }); return; }
    if (!o) return;
    if (Number.isFinite(stock) && stock !== o.stock) out.push({ kind: "stock", label, detail: `Estoque ${o.stock} → ${stock}` });
    if (r.is_active !== o.is_active) out.push({ kind: "active", label, detail: r.is_active ? "Será ativada" : "Será desativada (some da loja)" });
    if (r.sku !== o.sku || r.price_override !== o.price_override || r.low_stock_threshold !== o.low_stock_threshold) out.push({ kind: "info", label, detail: "Dados da variação alterados (SKU, preço ou alerta)" });
  });
  return out;
}

export function toPayload(d: VariantsDraft) {
  const names = d.hasOptions ? d.options.map((o) => norm(o.name)) : [];
  const colorIdx = names.findIndex(isColorName);
  return {
    options: names,
    variants: d.rows.filter((r) => !r.removed).map((r) => ({
      id: r.id,
      options: Object.fromEntries(names.map((n, i) => [n, norm(r.values[i] ?? "")])),
      color_hex: colorIdx >= 0 ? d.swatches[(r.values[colorIdx] ?? "").toLowerCase()] ?? null : null,
      sku: r.sku.trim() || null,
      price_override: r.price_override.trim() ? parseMoney(r.price_override) : null,
      stock: toInt(r.stock),
      expected_stock: r.orig ? r.orig.stock : undefined,
      low_stock_threshold: r.low_stock_threshold.trim() ? toInt(r.low_stock_threshold) : 3,
      is_active: r.is_active,
    })),
    delete_variants: d.rows.filter((r) => r.removed && r.id).map((r) => r.id as string),
  };
}

export { variantLabel };
