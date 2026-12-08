// Apresentação da trilha de auditoria (a tabela audit_log é preenchida por gatilhos no banco; só administradores leem).
export type AuditRow = {
  id: number; created_at: string; actor: string | null; action: "INSERT" | "UPDATE" | "DELETE";
  table_name: string; row_id: string | null; label: string | null; changes: Record<string, { de: string; para: string }>;
};

export const AUDIT_TABLE: Record<string, string> = {
  products: "Produto", product_variants: "Variação", categories: "Categoria", payment_methods: "Forma de pagamento",
  profiles: "Usuário", store_members: "Acesso à empresa", store_settings: "Configurações da loja", store_security: "Código de autorização",
  customers: "Cliente", service_orders: "Ordem de serviço", service_catalog: "Serviço do catálogo",
};
export const AUDIT_ACTION: Record<string, string> = { INSERT: "Criou", UPDATE: "Alterou", DELETE: "Excluiu" };
const FIELD: Record<string, string> = {
  name: "Nome", price: "Preço", promo_price: "Preço promocional", is_active: "Ativo", is_archived: "Arquivado", is_featured: "Destaque",
  description: "Descrição", category_id: "Categoria", role: "Papel", full_name: "Nome", image_url: "Imagem", label: "Variação",
  price_override: "Preço da variação", low_stock_threshold: "Alerta de estoque baixo", sku: "SKU", options: "Opções", option_names: "Opções do produto",
  pin_updated_at: "Código alterado", phone: "Telefone", whatsapp: "WhatsApp", address: "Endereço", position: "Posição",
  status: "Status", total: "Total", discount: "Desconto", paid_amount: "Valor pago", technician_id: "Técnico", diagnosis: "Diagnóstico",
  estimated_completion_at: "Previsão", email: "E-mail", document: "Documento", warranty_days: "Garantia (dias)", estimated_minutes: "Tempo estimado",
};

/** Texto curto do que mudou. Valores são truncados no banco e exibidos como texto (nunca como HTML). */
export function describeChanges(r: AuditRow): string {
  if (r.table_name === "store_security") return "O código de autorização foi definido ou alterado.";
  if (r.action !== "UPDATE") return r.label ?? "";
  return Object.entries(r.changes ?? {})
    .map(([k, v]) => `${FIELD[k] ?? k}: ${v.de} → ${v.para}`)
    .join(" · ");
}
