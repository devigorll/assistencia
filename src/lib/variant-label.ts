/** Nome legível de uma variação: "Preto / P". Itens antigos (só tamanho/cor) continuam funcionando. */
export function variantText(i: { variant_label?: string | null; label?: string | null; size?: string | null; color?: string | null }): string {
  const own = i.variant_label ?? i.label;
  if (own != null && own !== "") return own;
  return [i.color, i.size].filter(Boolean).join(" / ");
}
