import { formatBRL } from "@/lib/format";
import { variantText } from "@/lib/variant-label";

export type OrderResult = {
  id: string;
  code: string;
  customer_name: string;
  notes: string | null;
  total: number;
  items: { product_name: string; size: string; color: string; variant_label?: string | null; unit_price: number; quantity: number; subtotal: number }[];
};

/** Mantém só dígitos e garante o DDI 55. Retorna null se o número for curto demais. */
export function normalizeWhatsApp(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.length <= 11 ? `55${digits}` : digits;
}

/**
 * Link de conversa no WhatsApp (formato oficial https://wa.me/<DDI+DDD+número>?text=...).
 * Aceita o número como estiver cadastrado ("(11) 98407-9841", "11984079841" ou "5511984079841").
 */
export function whatsappChatUrl(raw: string | null | undefined, text?: string): string | null {
  const n = normalizeWhatsApp(raw);
  if (!n || n.length > 15) return null;
  return text ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : `https://wa.me/${n}`;
}

/** Mensagens prontas por contexto (o cliente pode editar antes de enviar). */
export const waText = {
  general: (store: string) => `Olá, ${store}! Vim pelo site e gostaria de atendimento.`,
  budget: (store: string) => `Olá, ${store}! Gostaria de um orçamento para conserto do meu celular.`,
  product: (store: string, product: string) => `Olá, ${store}! Tenho interesse no produto "${product}". Está disponível?`,
  order: (store: string, code: string) => `Olá, ${store}! Quero falar sobre a minha ordem de serviço ${code}.`,
};

export function buildOrderMessage(o: OrderResult): string {
  const lines = o.items.map(
    (i, n) =>
      `${n + 1}. ${i.product_name}\n${variantText(i) ? `   ${variantText(i)}\n` : ""}   ${i.quantity} x ${formatBRL(i.unit_price)} = ${formatBRL(i.subtotal)}`
  );
  return [
    `*Novo pedido ${o.code}*`,
    `Cliente: ${o.customer_name}`,
    "",
    "*Itens*",
    ...lines,
    "",
    `*Total: ${formatBRL(o.total)}*`,
    ...(o.notes ? ["", `Observações: ${o.notes}`] : []),
    "",
    "Pedido registrado pelo site. Aguardo a confirmação!",
  ].join("\n");
}

export function buildWhatsAppUrl(number: string, o: OrderResult): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(buildOrderMessage(o))}`;
}