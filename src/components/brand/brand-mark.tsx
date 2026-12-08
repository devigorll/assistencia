/** Símbolo da marca "Ligado": um raio (energia/"ligado"). Usa a cor do texto, então funciona em qualquer fundo. */
export function BrandMark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M13.5 2 4 13.6h6.2L9.3 22 20 9.9h-6.3z" />
    </svg>
  );
}
